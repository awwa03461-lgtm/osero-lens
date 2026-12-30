import { beforeEach, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { migrate, type Db } from '../src/server/db';
import { coverage, repairGaps, syncAll, syncTags, type Ctx } from '../src/indexer/sync';
import { crossCheckEvents, publishCapital } from '../src/indexer/publish';
import { NETWORKS } from '../src/lib/registry';
import { FakeChain, addr, E18, ZERO } from './chain';

const { ethereum: eth, base } = NETWORKS;
const wrap = (p: any): Db => ({ q: async (t, a = []) => (await p.query(t, a)).rows, tx: (fn) => (p.transaction ? p.transaction((x: any) => fn(wrap(x))) : fn(wrap(p))), close: () => p.close() });
let chain: FakeChain, db: Db, c: Ctx;
const A = addr(0xa1), B = addr(0xb2);

beforeEach(async () => {
  chain = new FakeChain(); db = wrap(new PGlite()); await migrate(db);
  chain.file(1, 10n ** 27n); // rate stays at 1.0 so expected dollars are easy to read
  chain.transfer(eth, 50, addr(9), A, 40n * E18);          // before the history window: opening balance
  chain.deposit(eth, 900, A, 1000, 3000);
  chain.deposit(eth, 1600, A, 500, 3000);
  chain.transfer(eth, 2300, A, ZERO, 700n * E18);           // withdrawal
  chain.deposit(base, 2310, A, 600, 3000);                  // same money, other network
  chain.deposit(base, 2400, B, 250, 3000);
  chain.deposit(base, 2500, addr(0xc3), 9999, 128);         // another interface, never tagged to Osero
  chain.deposit(eth, 2600, addr(0xd4), 5000, 3009);
  c = { db, hs: chain.hs(), rpc: chain.rpc(), deadline: Date.now() + 60_000, log: () => {}, walletsPerQuery: 2, marketFrom: 0 };
});
const count = async (t: string) => Number((await db.q(`select count(*) as n from ${t}`))[0]!.n);

describe('history engine', () => {
  it('reads everything, publishes only after every gate passes', async () => {
    expect(await syncAll(c)).toEqual({ complete: true, failed: [] });
    expect((await publishCapital(c)).gates.filter((g) => !g.passed).map((g) => g.name)).toEqual(['A second source agrees']);
    expect((await db.q("select publishable from snapshots where kind='capital'"))[0]!.publishable).toBe(false);
    expect((await crossCheckEvents(c, 6)).passed).toBe(true);
    const { gates, snapshot } = await publishCapital(c);
    expect(gates.every((g) => g.passed)).toBe(true);
    // Ethereum: 1000 + 500 in, 700 out newest first = 800. Base: 600 + 250.
    expect(snapshot!.totals).toMatchObject({ attributed: 1650, cumulativeDeposits: 2350, movedDeposits: 600, netNewDeposits: 1750, walletsEver: 2, walletsActive: 2, depositCount: 4 });
    expect(snapshot!.totals.tagged).toBe(1690); // plus the 40 that arrived without a code
    expect(snapshot!.codes.map((x) => [x.code, x.deposits])).toEqual([[3009, 5000], [3000, 2350]]);
    expect(await db.q('select count(*)::int as n from tag_events where code = 128')).toEqual([{ n: 0 }]);
  });
  it('continues after a crash without losing or repeating an event', async () => {
    chain.pageBlocks = 300;
    let pages = 0; const real = c.db.tx;
    c.db.tx = (fn) => real(async (t) => { const r = await fn(t); if (++pages === 4) throw new Error('power cut'); return r; });
    await expect(syncTags(c, eth)).rejects.toThrow('power cut');
    const [cov] = await coverage(db); expect(cov!.cursor).toBe(100 + 3 * 300); expect(cov!.gaps).toEqual([]);
    c.db.tx = real;
    expect((await syncAll(c)).complete).toBe(true);
    const before = [await count('tag_events'), await count('transfers')];
    chain.height += 500; await syncAll(c);
    expect([await count('tag_events'), await count('transfers')]).toEqual(before);
    expect((await coverage(db)).flatMap((s) => s.gaps)).toEqual([]);
  });
  it('survives a source that fails for a while', async () => { chain.failNext = 1; expect((await syncAll(c)).failed).toEqual([]); });
  it('keeps other networks going when one is down', async () => {
    const real = c.hs.page.bind(c.hs); c.hs.page = async (n, ...r) => { if (n.id === 'base') throw new Error('down'); return real(n, ...r); };
    const r = await syncAll(c); expect(r.complete).toBe(false); expect(r.failed).toEqual(['Base: down']);
    expect((await publishCapital(c)).gates[0]!.passed).toBe(false);
  });
  it('finds a gap, blocks publishing and repairs only that part', async () => {
    chain.pageBlocks = 300; await syncAll(c); await crossCheckEvents(c, 6);
    const total = await count('tag_events');
    await db.q("delete from scanned_ranges where stream_id='tags:ethereum' and from_block <= 900 and to_block > 900");
    await db.q('delete from tag_events where chain_id=1 and block_number between 700 and 999');
    const gaps = (await coverage(db)).flatMap((s) => s.gaps); expect(gaps).toEqual([{ from: 700, to: 1000 }]);
    expect((await publishCapital(c)).gates[0]!.passed).toBe(false);
    expect(await repairGaps(c)).toBe(1); expect(await count('tag_events')).toBe(total);
    expect((await coverage(db)).flatMap((s) => s.gaps)).toEqual([]);
  });
  it('refuses to let two runs move the same cursor', async () => {
    const real = c.hs.page.bind(c.hs); let raced = false;
    c.hs.page = async (n, f, t, x) => { const p = await real(n, f, t, x); if (!raced) { raced = true; await db.q('update streams set cursor_block = cursor_block + 1'); } return p; };
    await expect(syncTags(c, eth)).rejects.toThrow('another run moved the cursor'); expect(await count('tag_events')).toBe(0);
  });
  it('blocks publishing when a rebuilt balance differs from the chain', async () => {
    await syncAll(c); await crossCheckEvents(c, 6); await db.q('delete from transfers where block_number = 2300');
    const g = (await publishCapital(c)).gates.find((x) => x.name === 'Balances match the chain')!; expect(g.passed).toBe(false); expect(g.detail).toContain('2 of 3');
  });
  it('blocks publishing when the second source sees more', async () => {
    await syncAll(c); await db.q('delete from tag_events where block_number = 2400');
    const g = await crossCheckEvents(c, 60); expect(g.passed).toBe(false);
  });
});
