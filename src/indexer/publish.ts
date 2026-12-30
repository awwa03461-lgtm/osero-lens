import type { Ctx } from './sync';
import { coverage, saveSnapshot } from './sync';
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

/** The balance rebuilt from events must equal `balanceOf` for every tracked wallet at the same block. */
export async function reconcileBalances(c: Ctx, ledgers: WalletLedger[]): Promise<Gate> {
  let checked = 0, wrong = 0; const failed: string[] = [];
  for (const id of NETWORK_IDS) {
    const n = NETWORKS[id], list = ledgers.filter((l) => l.network === id);
    if (!list.length) continue;
    try {
      const [r] = await c.db.q('select min(scanned_to) as a, max(scanned_to) as b from wallets where chain_id = $1', [n.chainId]);
      if (Number(r!.a) < 1) throw new Error('wallet history not read yet');
      if (Number(r!.a) !== Number(r!.b)) throw new Error('not every wallet is complete to the same block');
      const answers = await c.rpc.calls(n, list.map((l) => ({ to: n.susds, data: call.balanceOf(l.wallet) })), Number(r!.b) - 1);
      list.forEach((l, i) => {
        const rebuilt = l.transfers.reduce((s, t) => s + (t.to === l.wallet ? t.shares : 0n) - (t.from === l.wallet ? t.shares : 0n), 0n);
        checked++; if (rebuilt !== uint(answers[i]!)) wrong++;
      });
    } catch (e) { failed.push(`${n.label}: ${(e as Error).message}`); }
  }
  const passed = checked > 0 && wrong === 0 && !failed.length;
  await record(c, 'balances', passed, { checked, wrong, failed });
  return { name: 'Balances match the chain', passed, detail: failed.length ? failed.join('; ') : `${checked - wrong} of ${checked} wallet balances rebuilt from events equal the on-chain balance` };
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
        const f = tagFilters(n)[0]!, topics = f.topics.map((t) => (t.length ? t : null)); while (topics.at(-1) === null) topics.pop();
        const logs: any[] = await c.rpc.one(n, 'eth_getLogs', [{ address: f.address[0], topics, fromBlock: `0x${from.toString(16)}`, toBlock: `0x${(to - 1).toString(16)}` }]);
        const theirs = logs.map((l) => ({ ...l, block: Number(l.blockNumber), logIndex: Number(l.logIndex) }))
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
  const cov = await coverage(c.db), gates: Gate[] = [coverageGate(cov)];
  const ledgers = await loadLedgers(c);
  gates.push(await reconcileBalances(c, ledgers));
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
