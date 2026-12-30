import { NETWORKS, NETWORK_IDS, OSERO_CODE, VAULT_PLACES, KNOWN_CODES } from './registry';
import type { NetworkId, PlaceId } from './drops/rules';
import { computeDrops, fromDay, summarizeNow, toDay, type DropsEvent, type DropsResult, type NowSummary, type PositionKey } from './drops/engine';
import { makeLeverage, makeValuer, SusdsRate, type MarketData } from './valuation';
import { decodeTag, decodeTransfer, walletFilters } from './sources/events';
import type { HyperSync, RawLog } from './sources/hypersync';

const ZERO = `0x${'0'.repeat(40)}`;
export const MAX_LOGS = 4000;
export type HistoryKind = 'osero-deposit' | 'other-deposit' | 'received' | 'withdrawn' | 'sent';
export interface HistoryRow { ts: number; network: NetworkId; place: PlaceId; kind: HistoryKind; usd: number; code?: number; tx: string }
export type CodedEvent = DropsEvent & { code?: number };
export interface WalletReport {
  address: string; asOf: number;
  networks: { id: NetworkId; complete: boolean; problem?: string; code: number | null; codeSince: number | null; susdsUsd: number }[];
  events: CodedEvent[]; history: HistoryRow[]; market: MarketData; flexBorrowPossible: boolean; unpriced: PlaceId[];
}
export interface NetworkLogs { logs: RawLog[]; scannedTo: number; complete: boolean; problem?: string }

/** Reads one wallet on one network, continuing from an earlier partial read when there is one. */
export async function fetchWallet(hs: HyperSync, id: NetworkId, address: string, deadline: number, prev?: NetworkLogs): Promise<NetworkLogs> {
  const n = NETWORKS[id], logs = [...(prev?.logs ?? [])]; let from = prev?.scannedTo ?? 0;
  try {
    const end = (await hs.height(n)) - n.confirmations;
    while (from < end) {
      if (Date.now() > deadline) return { logs, scannedTo: from, complete: false, problem: 'Reading took too long. Check again to continue from here.' };
      const p = await hs.page(n, from, end, walletFilters(n, address));
      logs.push(...p.logs); from = p.nextBlock;
      if (logs.length > MAX_LOGS) return { logs: [], scannedTo: 0, complete: false, problem: `More than ${MAX_LOGS.toLocaleString('en-US')} events. This looks like a service address, which Tag Check does not analyse.` };
    }
    return { logs, scannedTo: from, complete: true };
  } catch { return { logs, scannedTo: from, complete: false, problem: 'The data source did not answer.' }; }
}

export function buildWalletReport(address: string, byNet: Record<NetworkId, NetworkLogs>, market: MarketData): WalletReport {
  const me = address.toLowerCase(), value = makeValuer(market), rate = new SusdsRate(market.ssr);
  const events: CodedEvent[] = [], history: HistoryRow[] = [], networks: WalletReport['networks'] = []; let flexBorrowPossible = false; const unpriced = new Set<PlaceId>();
  for (const id of NETWORK_IDS) {
    const n = NETWORKS[id], src = byNet[id], logs = [...src.logs].sort((a, b) => a.block - b.block || a.logIndex - b.logIndex);
    const tagsByTx = new Map<string, { code: number; shares: bigint }[]>();
    for (const l of logs) { const t = decodeTag(n, l); if (t && t.wallet === me) tagsByTx.set(t.tx, [...(tagsByTx.get(t.tx) ?? []), t]); }
    let balance = 0n, code: number | null = null, codeSince: number | null = null;
    for (const l of logs) {
      const tag = decodeTag(n, l);
      if (tag) {
        if (tag.wallet !== me) continue;
        if (tag.code !== 0 && tag.code !== code) { code = tag.code; codeSince = tag.ts; }
        events.push({ t: tag.ts, key: `savings:${id}`, kind: tag.code === OSERO_CODE ? 'tag' : 'untag', code: tag.code });
        continue;
      }
      const t = decodeTransfer(l);
      if (!t || t.shares === 0n || t.from === t.to) continue;
      const vault = VAULT_PLACES.find((v) => v.token.toLowerCase() === l.address), susds = l.address === n.susds.toLowerCase();
      if (!vault && !susds) continue;
      const place: PlaceId = vault ? vault.place : 'savings', key: PositionKey = `${place}:${id}`, incoming = t.to === me, units = Number(t.shares) / 1e18;
      const usd = units * value(key, t.ts, t.ts);
      if (!Number.isFinite(usd)) { unpriced.add(place); continue; }
      events.push({ t: t.ts, key, kind: incoming ? 'in' : 'out', units });
      let kind: HistoryKind, used: number | undefined;
      if (susds) {
        balance += incoming ? t.shares : -t.shares;
        const list = tagsByTx.get(t.tx), i = incoming ? (list?.findIndex((x) => x.shares === t.shares) ?? -1) : -1;
        used = i >= 0 ? list!.splice(i, 1)[0]!.code : undefined;
        kind = incoming ? (used === OSERO_CODE ? 'osero-deposit' : used !== undefined ? 'other-deposit' : 'received') : t.to === ZERO || t.to === n.psm?.toLowerCase() ? 'withdrawn' : 'sent';
      } else {
        kind = incoming ? (t.from === ZERO ? 'other-deposit' : 'received') : t.to === ZERO ? 'withdrawn' : 'sent';
        // Yield+ shares go to the vault's request contract when a withdrawal is asked for.
        if (vault!.pricing === 'yield-plus' && !incoming) kind = 'withdrawn';
        if (place === 'yearn-usds1' && kind === 'sent' && t.ts >= fromDay('2026-12-22')) flexBorrowPossible = true;
      }
      history.push({ ts: t.ts, network: id, place, kind, usd, ...(used !== undefined ? { code: used } : {}), tx: t.tx });
    }
    networks.push({ id, complete: src.complete, ...(src.problem ? { problem: src.problem } : {}), code, codeSince, susdsUsd: (Number(balance) / 1e18) * rate.at(market.asOf) });
  }
  events.sort((a, b) => a.t - b.t); // stable: chain order is kept inside a second
  history.sort((a, b) => b.ts - a.ts);
  return { address: me, asOf: market.asOf, networks, events, history, market, flexBorrowPossible, unpriced: [...unpriced] };
}

export interface Estimate { result: DropsResult; now: NowSummary; low: number; high: number; reasons: ('leverage' | 'code-zero')[] }
const YIELD = /^gousd[ct]:/;

/**
 * The estimate and its honest range. Two things are not settled by public data: Yield+ leverage on days
 * that could not be rebuilt (1x to 5x), and whether a deposit with code 0 removes the Osero tag.
 */
export function estimateDrops(events: CodedEvent[], market: MarketData, until: number): Estimate {
  const usdPerUnit = makeValuer(market), lev = makeLeverage(market);
  const zeroKeeps = events.filter((e) => !(e.kind === 'untag' && e.code === 0)), zeroRemoves = events;
  const run = (ev: CodedEvent[], unknown: number) => {
    const opts = { until, usdPerUnit, leverage: (_: PlaceId, d: string) => lev.at(d) ?? unknown };
    return { r: computeDrops(ev, opts), opts };
  };
  const main = run(zeroKeeps, 1), reasons: Estimate['reasons'] = [];
  let low = main.r.total, high = main.r.total;
  if (events.some((e) => YIELD.test(e.key))) { const h = run(zeroKeeps, 5).r.total; if (h - main.r.total > 0.5) { high = h; reasons.push('leverage'); } }
  if (zeroKeeps.length !== zeroRemoves.length) { const l = run(zeroRemoves, 1).r.total; if (main.r.total - l > 0.5) { low = Math.min(low, l); reasons.push('code-zero'); } }
  return { result: main.r, now: summarizeNow(main.r, until, main.opts), low, high, reasons };
}
export const codeLabel = (code: number | null) => (code === null ? 'No code' : KNOWN_CODES[code]?.label ?? `Code ${code}`);
export { toDay };
