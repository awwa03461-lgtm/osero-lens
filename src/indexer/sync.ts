import type { Db } from '../server/db';
import { NETWORKS, NETWORK_IDS, HISTORY_START, type Network } from '../lib/registry';
import { SourceError, type HyperSync } from '../lib/sources/hypersync';
import type { Rpc } from '../lib/sources/rpc';
import { decodeTag, decodeTransfer, isFamily, isOsero, marketFilters, tagFilters, transferFilters, type TagEvent } from '../lib/sources/events';
import { buildMarket } from '../lib/valuation';
import { fromDay } from '../lib/drops/engine';

export interface Ctx { db: Db; hs: HyperSync; rpc: Rpc; deadline: number; log: (m: string) => void; walletsPerQuery?: number; /** First block for shared Ethereum history. */ marketFrom?: number }
export const outOfTime = (c: Ctx) => Date.now() >= c.deadline;
const WALLETS_PER_QUERY = 200;

async function target(c: Ctx, n: Network) { return (await c.hs.height(n)) - n.confirmations; }

async function openStream(c: Ctx, n: Network): Promise<{ id: string; cursor: number }> {
  const id = `tags:${n.id}`;
  let [row] = await c.db.q('select cursor_block from streams where id = $1', [id]);
  if (!row) {
    const start = await c.rpc.blockAt(n, fromDay(HISTORY_START));
    await c.db.q('insert into streams (id, chain_id, start_block, cursor_block) values ($1,$2,$3,$3) on conflict do nothing', [id, n.chainId, start]);
    [row] = await c.db.q('select cursor_block from streams where id = $1', [id]);
  }
  return { id, cursor: Number(row!.cursor_block) };
}
const placeholders = (rows: number, cols: number) =>
  Array.from({ length: rows }, (_, r) => `(${Array.from({ length: cols }, (_, k) => `$${r * cols + k + 1}`).join(',')})`).join(',');
async function insertMany(db: Db, head: string, tail: string, rows: unknown[][]) {
  for (let i = 0; i < rows.length; i += 500) { const part = rows.slice(i, i + 500); await db.q(`${head} values ${placeholders(part.length, part[0]!.length)} ${tail}`, part.flat()); }
}

/**
 * Reads every deposit that names a referral code, page by page. Events, the range record and the
 * cursor are committed together, so a crash can never leave a counted page without its data or the
 * other way round. The cursor update only succeeds from the position this run started at.
 */
export async function syncTags(c: Ctx, n: Network): Promise<boolean> {
  const s = await openStream(c, n), end = await target(c, n);
  const tracked = new Set((await c.db.q('select wallet from wallets where chain_id = $1', [n.chainId])).map((r) => r.wallet as string));
  await c.db.q('update streams set head_block = $2 where id = $1', [s.id, end]);
  let cursor = s.cursor;
  while (cursor < end) {
    if (outOfTime(c)) return false;
    const page = await c.hs.page(n, cursor, end, tagFilters(n));
    const keep: TagEvent[] = [], fresh = new Map<string, number>();
    for (const l of page.logs) {
      const e = decodeTag(n, l);
      if (!e) continue;
      if (isOsero(e.code) && !tracked.has(e.wallet)) { tracked.add(e.wallet); fresh.set(e.wallet, e.ts); }
      if (isFamily(e.code) || tracked.has(e.wallet)) keep.push(e);
    }
    await c.db.tx(async (db) => {
      const moved = await db.q('update streams set cursor_block = $3, last_error = null, updated_at = now() where id = $1 and cursor_block = $2 returning id', [s.id, cursor, page.nextBlock]);
      if (!moved.length) throw new Error(`${s.id}: another run moved the cursor, stopping this one`);
      await db.q('insert into scanned_ranges (stream_id, from_block, to_block, events) values ($1,$2,$3,$4)', [s.id, cursor, page.nextBlock, page.logs.length]);
      if (keep.length) await insertMany(db, 'insert into tag_events (chain_id, block_number, log_index, tx_hash, ts, code, wallet, assets_usd, shares)', 'on conflict do nothing',
        keep.map((e) => [n.chainId, e.block, e.logIndex, e.tx, e.ts, e.code, e.wallet, e.assetsUsd.toFixed(6), e.shares.toString()]));
      if (fresh.size) await insertMany(db, 'insert into wallets (chain_id, wallet, first_tag_ts)', 'on conflict do nothing', [...fresh].map(([w, ts]) => [n.chainId, w, ts]));
    });
    cursor = page.nextBlock;
    c.log(`${s.id}: block ${cursor} of ${end}, ${keep.length} kept`);
  }
  return true;
}

/** Completes the sUSDS history of every tracked wallet. A new wallet starts at block 0, so its opening balance is known. */
export async function syncTransfers(c: Ctx, n: Network): Promise<boolean> {
  const end = await target(c, n), size = c.walletsPerQuery ?? WALLETS_PER_QUERY;
  for (;;) {
    const [g] = await c.db.q('select scanned_to, count(*)::int as n from wallets where chain_id = $1 and scanned_to < $2 group by scanned_to order by scanned_to limit 1', [n.chainId, end]);
    if (!g) return true;
    const from0 = Number(g.scanned_to);
    const wallets = (await c.db.q('select wallet from wallets where chain_id = $1 and scanned_to = $2 order by wallet limit $3', [n.chainId, from0, size])).map((r) => r.wallet as string);
    let from = from0;
    while (from < end) {
      if (outOfTime(c)) return false;
      const page = await c.hs.page(n, from, end, transferFilters(n.susds, wallets));
      const rows = page.logs.map(decodeTransfer).filter((t) => t !== null && t.shares > 0n);
      await c.db.tx(async (db) => {
        if (rows.length) await insertMany(db, 'insert into transfers (chain_id, block_number, log_index, tx_hash, ts, sender, receiver, shares)', 'on conflict do nothing',
          rows.map((t) => [n.chainId, t!.block, t!.logIndex, t!.tx, t!.ts, t!.from, t!.to, t!.shares.toString()]));
        const moved = await db.q('update wallets set scanned_to = $4 where chain_id = $1 and scanned_to = $2 and wallet = any($3) returning wallet', [n.chainId, from, wallets, page.nextBlock]);
        if (moved.length !== wallets.length) throw new Error(`${n.id} transfers: another run is working on the same wallets, stopping this one`);
      });
      from = page.nextBlock;
    }
    c.log(`transfers:${n.id}: ${wallets.length} wallets complete to block ${end}`);
  }
}

export async function syncMarket(c: Ctx): Promise<void> {
  const n = NETWORKS.ethereum, end = await target(c, n), logs = [];
  for (let from = c.marketFrom ?? 20_600_000; from < end;) { const p = await c.hs.page(n, from, end, marketFilters()); logs.push(...p.logs); from = p.nextBlock; }
  const asOf = await c.rpc.blockTime(n, end - 1);
  const market = buildMarket(logs, asOf);
  if (!market.ssr.length) throw new Error('No savings-rate changes were returned, the sUSDS rate cannot be computed');
  await saveSnapshot(c.db, 'market', asOf, market, true);
}
export async function markContracts(c: Ctx, n: Network): Promise<void> {
  const rows = await c.db.q('select wallet from wallets where chain_id = $1 and is_contract is null limit 2000', [n.chainId]);
  if (!rows.length) return;
  const codes = await c.rpc.many(n, rows.map((r) => ({ method: 'eth_getCode', params: [r.wallet, 'latest'] })));
  // 0xef0100… marks an ordinary wallet that delegates to code (EIP-7702).
  const flags = codes.map((x: string) => x !== '0x' && !x.startsWith('0xef0100'));
  await c.db.tx(async (db) => { for (const f of [true, false]) await db.q('update wallets set is_contract = $3 where chain_id = $1 and wallet = any($2)', [n.chainId, rows.filter((_, i) => flags[i] === f).map((r) => r.wallet), f]); });
}
export async function saveSnapshot(db: Db, kind: string, asOf: number, payload: unknown, publishable: boolean) {
  await db.q('insert into snapshots (kind, as_of, payload, publishable) values ($1, to_timestamp($2), $3::text::jsonb, $4) on conflict (kind, as_of) do update set payload = excluded.payload, publishable = excluded.publishable', [kind, asOf, JSON.stringify(payload), publishable]);
}
/** Large snapshots keep their last few versions; small Foundry readings stay as one row per day. */
export async function pruneSnapshots(db: Db) {
  await db.q(`delete from snapshots s where kind <> 'foundry' and not publishable and as_of < (select max(as_of) from snapshots x where x.kind = s.kind)`);
  await db.q(`delete from snapshots s using (select kind, as_of, row_number() over (partition by kind order by as_of desc) as r from snapshots where kind <> 'foundry') x where s.kind = x.kind and s.as_of = x.as_of and x.r > 6`);
  await db.q(`delete from snapshots s using (select as_of, row_number() over (partition by date_trunc('day', as_of) order by as_of desc) as r from snapshots where kind = 'foundry') x where s.kind = 'foundry' and s.as_of = x.as_of and x.r > 1`);
}
export async function syncAll(c: Ctx): Promise<{ complete: boolean; failed: string[] }> {
  const failed: string[] = []; let complete = true;
  // Tag Check needs the savings-rate history, so a new database gets it first. Publishing refreshes it every run.
  if (!(await c.db.q("select 1 from snapshots where kind = 'market' limit 1")).length) await syncMarket(c).catch((e) => { failed.push(`market: ${e.message}`); });
  for (const id of NETWORK_IDS) {
    const n = NETWORKS[id];
    try {
      complete = (await syncTags(c, n)) && (await syncTransfers(c, n)) && complete;
      await markContracts(c, n);
    } catch (e) {
      // One network failing must not stop the others; its cursor stays where the last commit left it.
      complete = false;
      // A used-up rate budget is a pause, not a fault.
      if (e instanceof SourceError && e.status === 429) c.log(`${n.label}: rate budget used up, continuing in the next run`);
      else failed.push(`${n.label}: ${(e as Error).message}`);
      await c.db.q('update streams set last_error = $2, updated_at = now() where id = $1', [`tags:${n.id}`, (e as Error).message.slice(0, 300)]);
    }
  }
  await c.db.q("delete from lookup_cache where updated_at < now() - interval '7 days'");
  await pruneSnapshots(c.db);
  return { complete, failed };
}

export interface Coverage { stream: string; chainId: number; start: number; cursor: number; head: number | null; gaps: { from: number; to: number }[]; updatedAt: string; error: string | null }
/** Finds any hole between committed ranges, and any mismatch between the ranges and the cursor. */
export async function coverage(db: Db): Promise<Coverage[]> {
  const out: Coverage[] = [];
  for (const s of await db.q('select * from streams order by id')) {
    const start = Number(s.start_block), cursor = Number(s.cursor_block);
    const holes = await db.q(`with r as (select from_block, to_block, max(to_block) over (order by from_block rows between unbounded preceding and 1 preceding) as prev from scanned_ranges where stream_id = $1)
      select coalesce(prev, $2::bigint) as a, from_block as b from r where from_block > coalesce(prev, $2::bigint) order by 1`, [s.id, start]);
    const [m] = await db.q('select coalesce(max(to_block), $2::bigint) as t from scanned_ranges where stream_id = $1', [s.id, start]);
    const gaps = holes.map((h) => ({ from: Number(h.a), to: Number(h.b) }));
    if (Number(m!.t) < cursor) gaps.push({ from: Number(m!.t), to: cursor });
    out.push({ stream: s.id, chainId: s.chain_id, start, cursor, head: s.head_block === null ? null : Number(s.head_block), gaps, updatedAt: new Date(s.updated_at).toISOString(), error: s.last_error });
  }
  return out;
}
/** Re-reads only the missing pieces. Primary keys make a second read of the same block harmless. */
export async function repairGaps(c: Ctx): Promise<number> {
  let fixed = 0;
  for (const s of await coverage(c.db)) for (const g of s.gaps) {
    const n = Object.values(NETWORKS).find((x) => x.chainId === s.chainId)!;
    const osero = new Set((await c.db.q('select wallet from wallets where chain_id = $1', [n.chainId])).map((r) => r.wallet as string));
    for (let from = g.from; from < g.to;) {
      const p = await c.hs.page(n, from, g.to, tagFilters(n));
      const keep = p.logs.map((l) => decodeTag(n, l)).filter((e): e is TagEvent => !!e && (isFamily(e.code) || osero.has(e.wallet)));
      await c.db.tx(async (db) => {
        if (keep.length) await insertMany(db, 'insert into tag_events (chain_id, block_number, log_index, tx_hash, ts, code, wallet, assets_usd, shares)', 'on conflict do nothing', keep.map((e) => [n.chainId, e.block, e.logIndex, e.tx, e.ts, e.code, e.wallet, e.assetsUsd.toFixed(6), e.shares.toString()]));
        const first = keep.filter((e) => isOsero(e.code));
        if (first.length) await insertMany(db, 'insert into wallets as w (chain_id, wallet, first_tag_ts)', 'on conflict (chain_id, wallet) do update set first_tag_ts = least(w.first_tag_ts, excluded.first_tag_ts)', [...new Map(first.map((e) => [e.wallet, e])).values()].map((e) => [n.chainId, e.wallet, Math.min(...first.filter((f) => f.wallet === e.wallet).map((f) => f.ts))]));
        await db.q('insert into scanned_ranges (stream_id, from_block, to_block, events) values ($1,$2,$3,$4) on conflict (stream_id, from_block) do update set to_block = greatest(scanned_ranges.to_block, excluded.to_block)', [s.stream, from, p.nextBlock, p.logs.length]);
      });
      from = p.nextBlock;
    }
    fixed++;
  }
  return fixed;
}
