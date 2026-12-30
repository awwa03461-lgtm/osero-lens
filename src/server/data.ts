import 'server-only';
import { unstable_cache } from 'next/cache';
import { siteDb } from './db';
import { readFoundry, type FoundryState } from '../lib/foundry';
import { Rpc, call, uint } from '../lib/sources/rpc';
import { NETWORKS, VAULT_PLACES, FOUNDRY } from '../lib/registry';
import { compareDrift, WATCHED, type PageFacts, type WatchedId } from '../lib/drift';
import type { CapitalSnapshot } from '../lib/capital';
import type { Gate } from '../indexer/publish';
import type { Coverage } from '../indexer/sync';
import type { MarketData } from '../lib/valuation';
import type { Movements } from '../lib/movements';

/** A value the site can show, or the reason it cannot. Nothing is ever filled in. */
export type Maybe<T> = { ok: true; value: T; asOf: number } | { ok: false; reason: string };
const quiet = (where: string, e: unknown) => console.error(`[data] ${where}: ${(e as Error)?.message ?? e}`);

async function latest<T>(kind: string, publishableOnly = true): Promise<{ payload: T; asOf: number } | null> {
  const pending = siteDb(); if (!pending) return null;
  try {
    const [r] = await (await pending).q(`select payload, extract(epoch from as_of)::bigint as t from snapshots where kind = $1 ${publishableOnly ? 'and publishable' : ''} order by as_of desc limit 1`, [kind]);
    return r ? { payload: r.payload as T, asOf: Number(r.t) } : null;
  } catch (e) { quiet(kind, e); return null; }
}

export const getFoundry = unstable_cache(async (): Promise<Maybe<FoundryState>> => {
  try { const v = await readFoundry(new Rpc({ timeoutMs: 8000 })); return { ok: true, value: v, asOf: v.asOf }; } catch (e) { quiet('foundry', e); }
  const s = await latest<FoundryState>('foundry');
  return s ? { ok: true, value: s.payload, asOf: s.asOf } : { ok: false, reason: 'The Ethereum and Base nodes did not answer. This page tries again within ten minutes.' };
}, ['foundry-v1'], { revalidate: 600 });

export interface Surroundings { asOf: number; ssr: number; susdsAssets: number; yieldPlusUsdc: number; yieldPlusUsdt: number; yearnUsds1: number; flexSusds: number }
export const getSurroundings = unstable_cache(async (): Promise<Maybe<Surroundings>> => {
  try {
    const n = NETWORKS.ethereum, rpc = new Rpc({ timeoutMs: 8000 }), block = (await rpc.blockNumber(n)) - 3;
    const token = (p: string) => VAULT_PLACES.find((v) => v.place === p)!.token, supply = '0x18160ddd';
    const [r, asOf] = await Promise.all([
      rpc.calls(n, [{ to: n.susds, data: call.ssr() }, { to: n.susds, data: call.totalAssets() }, { to: token('gousdc'), data: supply }, { to: token('gousdt'), data: supply }, { to: token('yearn-usds1'), data: call.totalAssets() }, { to: token('flex-susds'), data: call.totalAssets() }, { to: n.susds, data: call.convertToAssets(10n ** 18n) }], block),
      rpc.blockTime(n, block),
    ]);
    const f = (i: number) => Number(uint(r[i]!)) / 1e18, ssr = Math.expm1(Math.log1p(Number(uint(r[0]!) - 10n ** 27n) / 1e27) * 31_536_000);
    return { ok: true, asOf, value: { asOf, ssr, susdsAssets: f(1), yieldPlusUsdc: f(2), yieldPlusUsdt: f(3), yearnUsds1: f(4), flexSusds: f(5) * f(6) } };
  } catch (e) { quiet('surroundings', e); return { ok: false, reason: 'The Ethereum node did not answer.' }; }
}, ['surroundings-v1'], { revalidate: 600 });

export type PublishedCapital = CapitalSnapshot & { gates: Gate[] };
export const getCapital = unstable_cache(async (): Promise<Maybe<PublishedCapital>> => {
  const s = await latest<PublishedCapital>('capital');
  return s ? { ok: true, value: s.payload, asOf: s.asOf } : { ok: false, reason: siteDb() ? 'The history has not passed every check yet.' : 'The history database is not connected yet.' };
}, ['capital-v1'], { revalidate: 600 });
export const getStatus = unstable_cache(async (): Promise<Maybe<{ gates: Gate[]; coverage: Coverage[] }>> => {
  const s = await latest<{ gates: Gate[]; coverage: Coverage[] }>('status');
  return s ? { ok: true, value: s.payload, asOf: s.asOf } : { ok: false, reason: 'No sync has run yet.' };
}, ['status-v1'], { revalidate: 300 });
export const getMovements = unstable_cache(async (): Promise<Maybe<Movements>> => {
  const s = await latest<Movements>('movements');
  return s ? { ok: true, value: s.payload, asOf: s.asOf } : { ok: false, reason: 'Transfers appear after the first sync.' };
}, ['movements-v2'], { revalidate: 600 });
export async function getMarket(): Promise<MarketData | null> { return (await latest<MarketData>('market'))?.payload ?? null; }

export const getDebtHistory = unstable_cache(async (): Promise<{ day: string; debt: number; line: number; placed: number }[]> => {
  const pending = siteDb(); if (!pending) return [];
  try {
    // Several readings can exist for one day until the next clean-up. The latest one of each day counts.
    const rows = (await (await pending).q("select to_char(as_of at time zone 'UTC','YYYY-MM-DD') as day, payload from snapshots where kind = 'foundry' order by as_of")).map((r) => ({ day: r.day, debt: r.payload.debt, line: r.payload.line, placed: r.payload.total }));
    return [...new Map(rows.map((r) => [r.day as string, r])).values()];
  } catch (e) { quiet('debt history', e); return []; }
}, ['debt-history-v2'], { revalidate: 3600 });

export const getDrift = unstable_cache(async () => {
  const pages: Partial<Record<WatchedId, PageFacts & { readAt: string }>> = {}, changes: { id: string; label: string; url: string; firstSeen: string; lastSeen: string; versions: number }[] = [];
  const pending = siteDb();
  if (pending) try {
    const rows = await (await pending).q('select url, facts, first_seen, last_seen, count(*) over (partition by url)::int as n from watched_pages order by last_seen');
    for (const r of rows) { const w = WATCHED.find((x) => x.url === r.url); if (w) pages[w.id] = { ...(r.facts as PageFacts), readAt: new Date(r.last_seen).toISOString().slice(0, 10) }; }
    for (const w of WATCHED) { const own = rows.filter((r) => r.url === w.url), r = own[own.length - 1]; if (r) changes.push({ id: w.id, label: w.label, url: w.url.replace(/\.md$/, ''), firstSeen: new Date(r.first_seen).toISOString(), lastSeen: new Date(r.last_seen).toISOString(), versions: r.n }); }
  } catch (e) { quiet('drift', e); }
  const f = await getFoundry();
  return { rows: compareDrift(pages, f.ok ? f.value : null), changes, chainAsOf: f.ok ? f.asOf : null };
}, ['drift-v1'], { revalidate: 600 });
export { FOUNDRY };
