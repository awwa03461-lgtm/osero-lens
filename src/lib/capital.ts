import { NETWORK_IDS, NETWORKS, KNOWN_CODES, OSERO_CODE } from './registry';
import type { NetworkId } from './drops/rules';
import { DAY, toDay, fromDay } from './drops/engine';
import type { SusdsRate } from './valuation';

const ZERO = `0x${'0'.repeat(40)}`;
export interface WalletLedger {
  wallet: string; network: NetworkId; isContract: boolean | null;
  transfers: { block: number; logIndex: number; ts: number; tx: string; from: string; to: string; shares: bigint }[];
  tags: { block: number; logIndex: number; ts: number; tx: string; code: number; assetsUsd: number; shares: bigint }[];
}
export interface DayRow { day: string; network: NetworkId; deposits: number; depositCount: number; withdrawn: number; sent: number; retaggedOut: number; retaggedIn: number; attributed: number; tagged: number }
export interface CapitalSnapshot {
  asOf: number; from: string;
  totals: {
    attributed: number; tagged: number; cumulativeDeposits: number; movedDeposits: number; netNewDeposits: number; depositCount: number;
    walletsEver: number; walletsActive: number; contractsEver: number; retaggedAway: number; top10Share: number | null;
  };
  networks: { network: NetworkId; attributed: number; cumulativeDeposits: number; walletsEver: number; walletsActive: number }[];
  days: DayRow[];
  users: { day: string; newWallets: number; everWallets: number; activeWallets: number }[];
  cohorts: { month: string; wallets: number; kept: Record<'30' | '60' | '90' | '180', { eligible: number; stayed: number } | null> }[];
  sizes: { label: string; wallets: number | null; capital: number | null }[];
  codes: { code: number; label: string; deposits: number; count: number; wallets: number }[];
  quality: { unmatchedDeposits: number; codeZeroAfterOsero: number };
}

const SIZE_STEPS: [string, number][] = [['Under $100', 100], ['$100 to $1K', 1e3], ['$1K to $10K', 1e4], ['$10K to $100K', 1e5], ['$100K to $1M', 1e6], ['Over $1M', Infinity]];
/** Groups smaller than this are not broken out, so no single wallet can be read from the distribution. */
export const MIN_GROUP = 5;
export const ACTIVE_USD = 100;
const MOVE_WINDOW = 7 * DAY;

interface Lot { shares: bigint; osero: boolean }

/**
 * Attributed capital: sUSDS that entered with the Osero code and is still there, while the wallet's
 * latest code on that network is Osero's. Withdrawals and transfers take the newest sUSDS first.
 * sUSDS that arrives by transfer or bridge is never attributed, so a move between networks lowers one
 * side and cannot be counted twice.
 */
export function buildCapital(ledgers: WalletLedger[], familyDeposits: { code: number; wallet: string; assetsUsd: number }[], rate: SusdsRate, from: string, asOf: number): CapitalSnapshot {
  const start = fromDay(from), lastDay = Math.floor((asOf - 1) / DAY) * DAY;
  const dayIndex = (ts: number) => Math.max(0, Math.floor((ts - start) / DAY)), nDays = Math.floor((lastDay - start) / DAY) + 1;
  const blank = () => Array.from({ length: nDays }, () => ({ deposits: 0, depositCount: 0, withdrawn: 0, sent: 0, retaggedOut: 0, retaggedIn: 0, attributed: 0, tagged: 0 }));
  const byNet = Object.fromEntries(NETWORK_IDS.map((n) => [n, blank()])) as Record<NetworkId, ReturnType<typeof blank>>;
  const closeRate = Array.from({ length: nDays }, (_, i) => rate.at(Math.min(start + (i + 1) * DAY, asOf)));
  const attributedByWallet = new Map<string, Float64Array>(), firstDeposit = new Map<string, number>(), contracts = new Set<string>();
  const flowsByWallet = new Map<string, { ts: number; out: number; in: number }[]>();
  const netActive = Object.fromEntries(NETWORK_IDS.map((n) => [n, { ever: new Set<string>(), active: 0 }])) as Record<NetworkId, { ever: Set<string>; active: number }>;
  let unmatched = 0, codeZero = 0, retaggedAway = 0;

  for (const led of ledgers) {
    const usd = (s: bigint, ts: number) => (Number(s) / 1e18) * rate.at(ts);
    const rows = byNet[led.network], lots: Lot[] = [];
    const series = attributedByWallet.get(led.wallet) ?? new Float64Array(nDays); attributedByWallet.set(led.wallet, series);
    const flows = flowsByWallet.get(led.wallet) ?? []; flowsByWallet.set(led.wallet, flows);
    if (led.isContract) contracts.add(led.wallet);
    const byTx = new Map<string, { code: number; shares: bigint }[]>();
    for (const t of led.tags) byTx.set(t.tx, [...(byTx.get(t.tx) ?? []), { code: t.code, shares: t.shares }]);
    const events = [
      ...led.transfers.filter((t) => t.from !== t.to).map((t) => ({ kind: 'transfer' as const, ...t })),
      ...led.tags.map((t) => ({ kind: 'tag' as const, ...t })),
    ].sort((a, b) => a.block - b.block || a.logIndex - b.logIndex);
    let tag: number | null = null, balance = 0n, osero = 0n, next = 0;
    const at = (ts: number) => rows[Math.min(dayIndex(ts), nDays - 1)]!;
    const closeUntil = (limitDay: number) => {
      for (; next < Math.min(limitDay, nDays); next++) {
        if (tag !== OSERO_CODE) continue;
        const a = (Number(osero) / 1e18) * closeRate[next]!;
        rows[next]!.attributed += a; rows[next]!.tagged += (Number(balance) / 1e18) * closeRate[next]!; series[next]! += a;
      }
    };
    for (const e of events) {
      if (e.ts >= start) closeUntil(dayIndex(e.ts));
      if (e.kind === 'transfer' && e.to === led.wallet) {
        const match = byTx.get(e.tx), i = match?.findIndex((m) => m.shares === e.shares) ?? -1;
        const code = i >= 0 ? match!.splice(i, 1)[0]!.code : null;
        lots.push({ shares: e.shares, osero: code === OSERO_CODE }); balance += e.shares;
        if (code === OSERO_CODE) osero += e.shares;
      } else if (e.kind === 'transfer') {
        let left = e.shares, lost = 0n; balance -= e.shares;
        while (left > 0n && lots.length) {
          const top = lots[lots.length - 1]!, take = top.shares < left ? top.shares : left;
          top.shares -= take; left -= take; if (top.osero) lost += take; if (top.shares === 0n) lots.pop();
        }
        osero -= lost;
        if (lost > 0n && tag === OSERO_CODE) {
          const v = usd(lost, e.ts), redeemed = e.to === ZERO || e.to === NETWORKS[led.network].psm?.toLowerCase();
          at(e.ts)[redeemed ? 'withdrawn' : 'sent'] += v; flows.push({ ts: e.ts, out: v, in: 0 });
        }
      } else if (e.code === OSERO_CODE) {
        if (tag !== OSERO_CODE && tag !== null) {
          const own = [...lots].reverse().find((l) => l.osero && l.shares === e.shares)?.shares ?? 0n;
          at(e.ts).retaggedIn += usd(osero - own, e.ts);
        }
        tag = OSERO_CODE;
        const row = at(e.ts); row.deposits += e.assetsUsd; row.depositCount++; flows.push({ ts: e.ts, out: 0, in: e.assetsUsd });
        firstDeposit.set(led.wallet, Math.min(firstDeposit.get(led.wallet) ?? Infinity, e.ts)); netActive[led.network].ever.add(led.wallet);
      } else if (e.code === 0) { if (tag === OSERO_CODE) codeZero++; }
      else { if (tag === OSERO_CODE) { const v = usd(osero, e.ts); at(e.ts).retaggedOut += v; } tag = e.code; }
    }
    closeUntil(nDays);
    for (const rest of byTx.values()) unmatched += rest.filter((r) => r.code === OSERO_CODE).length;
    if (tag === OSERO_CODE && (Number(osero) / 1e18) * closeRate[nDays - 1]! >= ACTIVE_USD) netActive[led.network].active++;
    if (tag !== null && tag !== OSERO_CODE) retaggedAway++;
  }

  // A deposit that follows the wallet's own withdrawal within seven days, on any network, is a move and not new money.
  let moved = 0, gross = 0;
  for (const flows of flowsByWallet.values()) {
    const pool: { ts: number; left: number }[] = [];
    for (const f of flows.sort((a, b) => a.ts - b.ts)) {
      if (f.out) { pool.push({ ts: f.ts, left: f.out }); continue; }
      gross += f.in; let need = f.in;
      for (const p of pool) { if (need <= 0) break; if (f.ts - p.ts > MOVE_WINDOW) continue; const take = Math.min(p.left, need); p.left -= take; need -= take; moved += take; }
    }
  }
  const days: DayRow[] = [];
  for (let i = 0; i < nDays; i++) for (const n of NETWORK_IDS) {
    const r = byNet[n][i]!;
    if (Object.values(r).some((v) => v !== 0)) days.push({ day: toDay(start + i * DAY), network: n, ...r });
  }
  const last = nDays - 1, now = [...attributedByWallet].map(([w, s]) => [w, s[last]!] as const);
  const firstByDay = new Array<number>(nDays).fill(0);
  for (const ts of firstDeposit.values()) firstByDay[Math.min(dayIndex(ts), last)]!++;
  let ever = 0;
  const users = firstByDay.map((newWallets, i) => {
    ever += newWallets; let active = 0;
    for (const s of attributedByWallet.values()) if (s[i]! >= ACTIVE_USD) active++;
    return { day: toDay(start + i * DAY), newWallets, everWallets: ever, activeWallets: active };
  });
  const cohorts = new Map<string, { wallets: number; kept: Record<string, { eligible: number; stayed: number }> }>();
  for (const [w, ts] of firstDeposit) {
    const d = dayIndex(ts), s = attributedByWallet.get(w)!;
    if (s[d]! < ACTIVE_USD) continue; // cohort members held $100 or more when their first day closed
    const m = toDay(ts).slice(0, 7), c = cohorts.get(m) ?? { wallets: 0, kept: {} }; cohorts.set(m, c); c.wallets++;
    for (const k of [30, 60, 90, 180]) if (d + k <= last) { const x = (c.kept[k] ??= { eligible: 0, stayed: 0 }); x.eligible++; if (s[d + k]! >= ACTIVE_USD) x.stayed++; }
  }
  const sizes = SIZE_STEPS.map(([label, max], i) => {
    const min = i ? SIZE_STEPS[i - 1]![1] : 0.01, inside = now.filter(([, v]) => v >= min && v < max);
    const small = inside.length > 0 && inside.length < MIN_GROUP;
    return { label, wallets: small ? null : inside.length, capital: small ? null : inside.reduce((a, [, v]) => a + v, 0) };
  });
  const codes = new Map<number, { deposits: number; count: number; wallets: Set<string> }>();
  for (const f of familyDeposits) { const c = codes.get(f.code) ?? { deposits: 0, count: 0, wallets: new Set<string>() }; codes.set(f.code, c); c.deposits += f.assetsUsd; c.count++; c.wallets.add(f.wallet); }
  const attributed = now.reduce((a, [, v]) => a + v, 0), active = now.filter(([, v]) => v >= ACTIVE_USD).length;
  const sum = (n: NetworkId, k: 'deposits') => byNet[n].reduce((a, r) => a + r[k], 0);
  return {
    asOf, from,
    totals: {
      attributed, tagged: NETWORK_IDS.reduce((a, n) => a + byNet[n][last]!.tagged, 0), cumulativeDeposits: gross, movedDeposits: moved, netNewDeposits: gross - moved,
      depositCount: NETWORK_IDS.reduce((a, n) => a + byNet[n].reduce((x, r) => x + r.depositCount, 0), 0),
      walletsEver: firstDeposit.size, walletsActive: active, contractsEver: [...contracts].filter((w) => firstDeposit.has(w)).length, retaggedAway,
      top10Share: active >= 20 && attributed > 0 ? now.map(([, v]) => v).sort((a, b) => b - a).slice(0, 10).reduce((a, b) => a + b, 0) / attributed : null,
    },
    networks: NETWORK_IDS.map((n) => ({ network: n, attributed: byNet[n][last]!.attributed, cumulativeDeposits: sum(n, 'deposits'), walletsEver: netActive[n].ever.size, walletsActive: netActive[n].active })),
    days, users,
    cohorts: [...cohorts].sort().map(([month, c]) => ({ month, wallets: c.wallets, kept: Object.fromEntries(['30', '60', '90', '180'].map((k) => [k, c.kept[k] ?? null])) as any })),
    sizes,
    codes: [...codes].sort((a, b) => b[1].deposits - a[1].deposits).map(([code, c]) => ({ code, label: KNOWN_CODES[code]?.label ?? 'Holder not public', deposits: c.deposits, count: c.count, wallets: c.wallets.size })),
    quality: { unmatchedDeposits: unmatched, codeZeroAfterOsero: codeZero },
  };
}
