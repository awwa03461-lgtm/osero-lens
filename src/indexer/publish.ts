import type { Ctx } from './sync';
import { coverage, saveSnapshot, syncMarket, syncTags, syncTransfers } from './sync';
import { NETWORKS, NETWORK_IDS, HISTORY_START, CODE_RANGE, type Network } from '../lib/registry';
import { buildCapital, type WalletLedger, type CapitalSnapshot } from '../lib/capital';
import { SusdsRate, type MarketData } from '../lib/valuation';
import { call, uint } from '../lib/sources/rpc';
import { decodeTag, isOsero, tagFilters, TOPIC, pad } from '../lib/sources/events';

export interface Gate { name: string; passed: boolean; detail: string }
const byChain = (id: number): Network => Object.values(NETWORKS).find((n) => n.chainId === id)!;
async function record(c: Ctx, name: string, passed: boolean, detail: unknown) {
  await c.db.q('insert into checks (name, passed, detail) values ($1,$2,$3::text::jsonb)', [name, passed, JSON.stringify(detail)]);
}
const big = (v: unknown) => BigInt(String(v));

export async function loadLedgers(c: Ctx): Promise<WalletLedger[]> {
  const map = new Map<string, WalletLedger>();
  for (const w of await c.db.q('select chain_id, wallet, is_contract from wallets')) map.set(`${w.chain_id}:${w.wallet}`, { wallet: w.wallet, network: byChain(w.chain_id).id, isContract: w.is_contract, transfers: [], tags: [] });
  for (const t of await c.db.q('select * from transfers order by chain_id, block_number, log_index')) {
    const row = { block: Number(t.block_number), logIndex: t.log_index, ts: Number(t.ts), tx: t.tx_hash, from: t.sender, to: t.receiver, shares: big(t.shares) };
    for (const a of new Set([t.sender, t.receiver])) map.get(`${t.chain_id}:${a}`)?.transfers.push(row);
  }
  for (const t of await c.db.q('select * from tag_events order by chain_id, block_number, log_index'))
    map.get(`${t.chain_id}:${t.wallet}`)?.tags.push({ block: Number(t.block_number), logIndex: t.log_index, ts: Number(t.ts), tx: t.tx_hash, code: t.code, assetsUsd: Number(t.assets_usd), shares: big(t.shares) });
  return [...map.values()];
}

/**
 * The balance rebuilt from events must equal `balanceOf` for every tracked wallet at the same block.
 * Public nodes keep only recent state, so each network is brought up to date right before it is asked.
 */
export async function reconcileBalances(c: Ctx): Promise<Gate> {
  let checked = 0, wrong = 0; const failed: string[] = [];
  for (const id of NETWORK_IDS) {
    const n = NETWORKS[id];
    try {
      const [s] = await c.db.q('select cursor_block, head_block from streams where id = $1', [`tags:${id}`]);
      if (!s || s.head_block === null || Number(s.cursor_block) < Number(s.head_block)) throw new Error('history still being read');
      if (!(await syncTags(c, n)) || !(await syncTransfers(c, n))) throw new Error('history still being read');
      const rows = await c.db.q(`select w.wallet, w.scanned_to,
          (coalesce((select sum(shares) from transfers t where t.chain_id = w.chain_id and t.receiver = w.wallet), 0)
         - coalesce((select sum(shares) from transfers t where t.chain_id = w.chain_id and t.sender = w.wallet), 0))::text as shares
        from wallets w where w.chain_id = $1`, [n.chainId]);
      if (!rows.length) continue;
      const blocks = new Set(rows.map((r) => Number(r.scanned_to)));
      if (blocks.size !== 1) throw new Error('not every wallet is complete to the same block');
      const answers = await c.rpc.calls(n, rows.map((r) => ({ to: n.susds, data: call.balanceOf(r.wallet) })), [...blocks][0]! - 1);
      rows.forEach((r, i) => { checked++; if (big(r.shares) !== uint(answers[i]!)) wrong++; });
    } catch (e) { failed.push(`${n.label}: ${(e as Error).message}`); }
  }
  const passed = checked > 0 && wrong === 0 && !failed.length;
  await record(c, 'balances', passed, { checked, wrong, failed });
  return { name: 'Balances match the chain', passed, detail: [checked > 0 && `${checked - wrong} of ${checked} wallet balances rebuilt from events equal the on-chain balance`, ...failed].filter(Boolean).join('; ') };
}

type NodeLog = { address: string; topics: (string | null)[]; data: string; blockNumber: string; logIndex: string; transactionHash: string };
/** A provider other than HyperSync: public nodes first, then the Blockscout explorer of that network. */
async function secondSource(c: Ctx, n: Network, from: number, to: number): Promise<NodeLog[]> {
  const f = tagFilters(n)[0]!, topics = f.topics.map((t) => (t.length ? t : null)); while (topics.at(-1) === null) topics.pop();
  try { return await c.rpc.one(n, 'eth_getLogs', [{ address: f.address[0], topics, fromBlock: `0x${from.toString(16)}`, toBlock: `0x${(to - 1).toString(16)}` }]); }
  catch (e) {
    if (process.env.RPC_URL_TEMPLATE) throw e;
    const q = new URLSearchParams({ module: 'logs', action: 'getLogs', address: f.address[0]!, fromBlock: String(from), toBlock: String(to - 1) });
    f.topics.forEach((t, i) => { if (t.length) { q.set(`topic${i}`, t[0]!); if (i) q.set(`topic0_${i}_opr`, 'and'); } });
    const res = await fetch(`${n.blockscout}/api?${q}`, { signal: AbortSignal.timeout(30_000) }), body = await res.json().catch(() => null);
    if (!res.ok || !Array.isArray(body?.result)) throw new Error(`${(e as Error).message}; Blockscout answered ${res.status}`);
    if (body.result.length >= 1000) throw new Error('Blockscout returned a cut-off list');
    return body.result;
  }
}

/** Compares stored events with a second provider in random windows, plus the busiest stored blocks. */
export async function crossCheckEvents(c: Ctx, windows = 12, span = 900): Promise<Gate> {
  let compared = 0, stored = 0; const problems: string[] = [];
  for (const s of await coverage(c.db)) {
    const n = byChain(s.chainId);
    if (s.cursor - s.start < span) { problems.push(`${n.label}: not enough history yet`); continue; }
    const known = await c.db.q('select block_number from tag_events where chain_id = $1 and code = 3000 order by random() limit $2', [n.chainId, windows / 2]);
    const starts = [...known.map((k) => Math.max(s.start, Number(k.block_number) - 5)), ...Array.from({ length: windows - known.length }, () => s.start + Math.floor(Math.random() * (s.cursor - s.start - span)))];
    for (const from of starts) {
      const to = Math.min(from + span, s.cursor);
      try {
        const hex = (v: string) => (v === '0x' ? 0 : Number(v));
        const theirs = (await secondSource(c, n, from, to)).map((l) => ({ ...l, topics: l.topics.filter((t): t is string => !!t), block: hex(l.blockNumber), logIndex: hex(l.logIndex) }))
          .filter((l) => { const t = decodeTag(n, { block: l.block, ts: 0, logIndex: l.logIndex, tx: l.transactionHash, address: l.address.toLowerCase(), topics: l.topics, data: l.data }); return t && isOsero(t.code); })
          .map((l) => `${l.block}:${l.logIndex}`).sort();
        const ours = (await c.db.q('select block_number, log_index from tag_events where chain_id = $1 and code = 3000 and block_number >= $2 and block_number < $3', [n.chainId, from, to])).map((r) => `${r.block_number}:${r.log_index}`).sort();
        compared++; stored += ours.length;
        if (theirs.join() !== ours.join()) problems.push(`${n.label} ${from}-${to}: ${ours.length} stored, ${theirs.length} at the second source`);
      } catch (e) { problems.push(`${n.label} ${from}: ${(e as Error).message}`); }
    }
  }
  const passed = compared > 0 && !problems.length;
  await record(c, 'events', passed, { compared, stored, problems: problems.slice(0, 20) });
  return { name: 'A second source agrees', passed, detail: passed ? `${compared} block windows compared, ${stored} Osero deposits identical in both` : problems.slice(0, 3).join('; ') || 'nothing compared yet' };
}

export function coverageGate(cov: Awaited<ReturnType<typeof coverage>>): Gate {
  const missing = NETWORK_IDS.filter((n) => !cov.some((s) => s.stream === `tags:${n}`));
  const gaps = cov.reduce((a, s) => a + s.gaps.length, 0), behind = cov.filter((s) => s.head === null || s.cursor < s.head);
  const passed = !missing.length && !gaps && !behind.length;
  return { name: 'History is complete', passed, detail: passed ? 'All five networks read without a gap' : [missing.length && `not started: ${missing.join(', ')}`, gaps && `${gaps} gaps`, behind.length && `still reading: ${behind.map((s) => s.stream.slice(5)).join(', ')}`].filter(Boolean).join('; ') };
}

export async function publishCapital(c: Ctx): Promise<{ gates: Gate[]; snapshot: CapitalSnapshot | null }> {
  const balances = await reconcileBalances(c), cov = await coverage(c.db), gates: Gate[] = [coverageGate(cov), balances];
  await syncMarket(c).catch((e) => c.log(`note: savings-rate history not refreshed: ${(e as Error).message}`));
  const ledgers = await loadLedgers(c);
  const [ev] = await c.db.q("select passed, detail, ran_at from checks where name = 'events' and ran_at > now() - interval '72 hours' order by ran_at desc limit 1");
  gates.push(ev ? { name: 'A second source agrees', passed: ev.passed, detail: ev.passed ? `${ev.detail.compared} block windows compared, ${ev.detail.stored} Osero deposits identical in both` : (ev.detail.problems ?? []).slice(0, 3).join('; ') } : { name: 'A second source agrees', passed: false, detail: 'no comparison in the last 72 hours' });
  const [m] = await c.db.q("select payload from snapshots where kind = 'market' order by as_of desc limit 1");
  let snapshot: CapitalSnapshot | null = null, asOf = Math.floor(Date.now() / 1000);
  if (m && ledgers.length) {
    const market = m.payload as MarketData; asOf = market.asOf;
    const family = (await c.db.q('select code, wallet, assets_usd from tag_events where code between $1 and $2', [CODE_RANGE.from, CODE_RANGE.to])).map((r) => ({ code: r.code as number, wallet: r.wallet as string, assetsUsd: Number(r.assets_usd) }));
    snapshot = buildCapital(ledgers, family, new SusdsRate(market.ssr), HISTORY_START, asOf);
    gates.push({ name: 'Every deposit is matched', passed: snapshot.quality.unmatchedDeposits === 0, detail: snapshot.quality.unmatchedDeposits ? `${snapshot.quality.unmatchedDeposits} deposits have no matching sUSDS transfer` : 'Each Osero deposit has its sUSDS transfer in the same transaction' });
  } else gates.push({ name: 'Every deposit is matched', passed: false, detail: 'no data yet' });
  const ok = gates.every((g) => g.passed);
  if (snapshot) await saveSnapshot(c.db, 'capital', asOf, { ...snapshot, gates }, ok);
  await saveSnapshot(c.db, 'status', Math.floor(Date.now() / 1000), { gates, coverage: cov }, true);
  return { gates, snapshot };
}
export { TOPIC, pad };
