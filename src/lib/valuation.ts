import type { NetworkId, PlaceId } from './drops/rules';
import { DAY, toDay, type PositionKey } from './drops/engine';
import { VAULT_PLACES } from './registry';
import { TOPIC, word } from './sources/events';
import type { RawLog } from './sources/hypersync';

const RAY = 10n ** 27n;
const lnRate = (ssr: bigint) => Math.log1p(Number(ssr - RAY) / 1e27);
export type SsrChange = [ts: number, ssr: string];

/**
 * sUSDS redemption rate at any second, rebuilt from the savings-rate changes stored on chain.
 * The contract starts at 1.0 and compounds every second, so no price feed is needed.
 */
export class SusdsRate {
  private readonly points: { ts: number; ln: number; rate: number }[] = [];
  constructor(readonly changes: SsrChange[]) {
    if (!changes.length) throw new Error('The sUSDS rate needs at least one savings-rate change');
    let ln = 0, prev: { ts: number; rate: number } | null = null;
    for (const [ts, hex] of [...changes].sort((a, b) => a[0] - b[0])) {
      if (prev) ln += (ts - prev.ts) * prev.rate;
      const rate = lnRate(BigInt(hex));
      this.points.push({ ts, ln, rate }); prev = { ts, rate };
    }
  }
  at(ts: number): number {
    let lo = 0, hi = this.points.length - 1;
    if (ts <= this.points[0]!.ts) return 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (this.points[m]!.ts <= ts) lo = m; else hi = m - 1; }
    const p = this.points[lo]!;
    return Math.exp(p.ln + (ts - p.ts) * p.rate);
  }
  apy(ts = Infinity): number {
    const p = [...this.points].reverse().find((x) => x.ts <= ts) ?? this.points[0]!;
    return Math.expm1(p.rate * 31_536_000);
  }
}

/** Plain data that travels to the browser and into the database. */
export interface MarketData {
  ssr: SsrChange[];
  /** Assets per share, by vault place: one point per day at most. */
  prices: Partial<Record<PlaceId, [ts: number, price: number][]>>;
  /** Estimated time-weighted leverage of the Yield+ strategy per UTC day. */
  leverage: Record<string, number>;
  asOf: number;
}

export function buildMarket(logs: RawLog[], asOf: number): MarketData {
  const ssrKey = `0x${'737372'.padEnd(64, '0')}`; // "ssr"
  const ssr = logs.filter((l) => l.topics[0] === TOPIC.file && l.topics[1] === ssrKey).map((l): SsrChange => [l.ts, `0x${word(l.data, 0).toString(16)}`]);
  const prices: MarketData['prices'] = {};
  for (const v of VAULT_PLACES) {
    if (v.pricing === 'yield-plus') continue;
    const daily = new Map<string, [number, number]>();
    for (const l of logs) {
      if (l.address !== v.token.toLowerCase() || (l.topics[0] !== TOPIC.vaultDeposit && l.topics[0] !== TOPIC.vaultWithdraw)) continue;
      const assets = word(l.data, 0), shares = word(l.data, 1);
      if (shares < 10n ** 15n) continue; // rounding noise
      daily.set(toDay(l.ts), [l.ts, Number(assets) / Number(shares)]);
    }
    prices[v.place] = [...daily.values()];
  }
  return { ssr, prices, leverage: ssr.length ? strategyLeverage(logs, new SusdsRate(ssr), asOf) : {}, asOf };
}

/**
 * Exposure divided by equity of the Yield+ strategy on Morpho, sampled every hour.
 * Debt grows by interest between two events of the same market; that drift is ignored.
 */
export function strategyLeverage(logs: RawLog[], rate: SusdsRate, asOf: number): Record<string, number> {
  const events = logs.filter((l) => ([TOPIC.morphoSupplyCollateral, TOPIC.morphoWithdrawCollateral, TOPIC.morphoBorrow, TOPIC.morphoRepay] as string[]).includes(l.topics[0]!));
  if (!events.length) return {};
  const markets = new Map<string, { collateral: bigint; debtShares: bigint; perShare: number }>();
  const apply = (l: RawLog) => {
    const m = markets.get(l.topics[1]!) ?? { collateral: 0n, debtShares: 0n, perShare: 0 };
    markets.set(l.topics[1]!, m);
    if (l.topics[0] === TOPIC.morphoSupplyCollateral) m.collateral += word(l.data, 0);
    else if (l.topics[0] === TOPIC.morphoWithdrawCollateral) m.collateral -= word(l.data, 1);
    else {
      const o = l.topics[0] === TOPIC.morphoBorrow ? 1 : 0, assets = word(l.data, o), shares = word(l.data, o + 1);
      if (shares > 0n && assets > 1_000_000n) m.perShare = Number(assets) / Number(shares);
      m.debtShares += o ? shares : -shares;
    }
  };
  const sums = new Map<string, { x: number; n: number }>();
  let i = 0;
  for (let t = Math.ceil(events[0]!.ts / 3600) * 3600; t <= asOf; t += 3600) {
    while (i < events.length && events[i]!.ts <= t) apply(events[i++]!);
    let exposure = 0, debt = 0;
    for (const m of markets.values()) { exposure += (Number(m.collateral) / 1e18) * rate.at(t); debt += (Number(m.debtShares) * m.perShare) / 1e6; }
    const equity = exposure - debt;
    if (exposure < 1 || equity <= 0) continue;
    const day = toDay(t), s = sums.get(day) ?? { x: 0, n: 0 };
    s.x += exposure / equity; s.n++; sums.set(day, s);
  }
  return Object.fromEntries([...sums].map(([d, s]) => [d, s.x / s.n]));
}

/** Dollar value of one unit in a position. Works in the browser for forecasts too: the latest rate is carried forward. */
export function makeValuer(m: MarketData): (key: PositionKey, at: number, openedAt: number) => number {
  const rate = new SusdsRate(m.ssr);
  const priceAt = (points: [number, number][] | undefined, t: number): number => {
    if (!points?.length) return NaN;
    if (t <= points[0]![0]) return points[0]![1];
    for (let i = 1; i < points.length; i++) {
      const [t1, p1] = points[i]!, [t0, p0] = points[i - 1]!;
      if (t <= t1) return p0 + ((p1 - p0) * (t - t0)) / (t1 - t0);
    }
    return points[points.length - 1]![1];
  };
  return (key, at, openedAt) => {
    const place = key.split(':')[0] as PlaceId;
    if (place === 'savings') return rate.at(at);
    if (place === 'yearn-usds1') return priceAt(m.prices['yearn-usds1'], at);
    if (place === 'flex-susds') return priceAt(m.prices['flex-susds'], at) * rate.at(at);
    if (place === 'gousdc' || place === 'gousdt') return rate.at(at) / rate.at(openedAt);
    return 1;
  };
}
export function makeLeverage(m: MarketData): { at: (day: string) => number | null; latest: number | null; days: number } {
  const days = Object.keys(m.leverage).sort(), latest = days.length ? m.leverage[days[days.length - 1]!]! : null;
  return { latest, days: days.length, at: (day) => m.leverage[day] ?? (latest !== null && day > days[days.length - 1]! ? latest : null) };
}
export type { NetworkId };
export { DAY };
