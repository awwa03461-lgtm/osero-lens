import { describe, expect, it } from 'vitest';
import { buildWalletReport, estimateDrops, fetchWallet, type NetworkLogs } from '../src/lib/wallet';
import { NETWORKS, NETWORK_IDS, VAULT_PLACES } from '../src/lib/registry';
import { TOPIC, pad } from '../src/lib/sources/events';
import type { NetworkId } from '../src/lib/drops/rules';
import type { MarketData } from '../src/lib/valuation';
import { fromDay, DAY } from '../src/lib/drops/engine';
import { FakeChain, addr, E18, ZERO } from './chain';

const eth = NETWORKS.ethereum, me = addr(0xabc), flat = `0x${(10n ** 27n).toString(16)}`, day = (d: string) => 100 + (fromDay(d) - fromDay('2026-01-01')) / 3600;
async function report(setup: (c: FakeChain) => void, market: Partial<MarketData> = {}, asOf = fromDay('2026-08-01')) {
  const c = new FakeChain(); c.height = 9000; setup(c);
  const parts = await Promise.all(NETWORK_IDS.map(async (n) => [n, await fetchWallet(c.hs(), n, me, Date.now() + 5000)] as const));
  return buildWalletReport(me, Object.fromEntries(parts) as Record<NetworkId, NetworkLogs>, { ssr: [[1, flat]], prices: {}, leverage: {}, asOf, ...market });
}
describe('Tag Check', () => {
  it('counts older sUSDS only from the moment the wallet gets the Osero code', async () => {
    const r = await report((c) => { c.transfer(eth, day('2026-07-01'), addr(5), me, 1000n * E18); c.deposit(eth, day('2026-07-11'), me, 500, 3000); });
    const e = estimateDrops(r.events, r.market, r.asOf);
    let want = 0; for (let d = 0; d < 21; d++) want += 1500 * (1 + d / 300);
    expect(e.result.total).toBeCloseTo(want, 6); expect(r.networks[0]).toMatchObject({ code: 3000, susdsUsd: 1500 });
    expect(r.history.map((h) => h.kind)).toEqual(['osero-deposit', 'received']);
  });
  it('shows another code as not counted', async () => {
    const r = await report((c) => { c.deposit(eth, day('2026-07-01'), me, 500, 3000); c.deposit(eth, day('2026-07-11'), me, 500, 3500); });
    const e = estimateDrops(r.events, r.market, r.asOf); expect(r.networks[0]!.code).toBe(3500); expect(e.now.dropsPerDay).toBe(0); expect(e.result.days.at(-1)!.day).toBe('2026-07-10');
  });
  it('gives a range when code 0 leaves the tag unclear', async () => {
    const r = await report((c) => { c.deposit(eth, day('2026-07-01'), me, 500, 3000); c.deposit(eth, day('2026-07-11'), me, 500, 0); });
    const e = estimateDrops(r.events, r.market, r.asOf); expect(e.reasons).toEqual(['code-zero']); expect(e.low).toBeLessThan(e.high); expect(r.networks[0]!.code).toBe(3000);
  });
  it('gives a range when Yield+ leverage is unknown', async () => {
    const go = VAULT_PLACES[0]!.token.toLowerCase(), asOf = fromDay('2026-12-29'), log = { block: 8000, ts: fromDay('2026-12-01'), logIndex: 1, tx: '0x1', address: go, topics: [TOPIC.transfer, pad(ZERO), pad(me)], data: `0x${(1000n * E18).toString(16).padStart(64, '0')}` };
    const empty: NetworkLogs = { logs: [], scannedTo: 1, complete: true }, nets = Object.fromEntries(NETWORK_IDS.map((n) => [n, n === 'ethereum' ? { ...empty, logs: [log] } : empty])) as any, m: MarketData = { ssr: [[1, flat]], prices: {}, leverage: {}, asOf };
    const r = buildWalletReport(me, nets, m), e = estimateDrops(r.events, m, asOf);
    expect(e.reasons).toEqual(['leverage']); expect(e.high / e.low).toBeCloseTo(5, 6);
    const known = estimateDrops(r.events, { ...m, leverage: { '2026-12-22': 4, '2026-12-28': 4 } }, asOf); expect(known.high).toBeGreaterThan(known.low);
  });
  it('leaves out a vault it cannot value and says so', async () => {
    const yv = VAULT_PLACES[2]!.token.toLowerCase(), l = { block: 1, ts: fromDay('2026-12-23'), logIndex: 1, tx: '0x1', address: yv, topics: [TOPIC.transfer, pad(ZERO), pad(me)], data: `0x${E18.toString(16).padStart(64, '0')}` }, empty: NetworkLogs = { logs: [], scannedTo: 1, complete: true };
    const r = buildWalletReport(me, Object.fromEntries(NETWORK_IDS.map((n) => [n, n === 'ethereum' ? { ...empty, logs: [l] } : empty])) as any, { ssr: [[1, flat]], prices: {}, leverage: {}, asOf: fromDay('2026-12-23') + 3 * DAY });
    expect(r.unpriced).toEqual(['yearn-usds1']); expect(r.events).toEqual([]);
  });
  it('returns a partial result when time runs out and continues from there', async () => {
    const c = new FakeChain(); c.height = 9000; c.deposit(eth, 6000, me, 500, 3000);
    const a = await fetchWallet(c.hs(), 'ethereum', me, Date.now() - 1); expect(a).toMatchObject({ complete: false, scannedTo: 0 });
    let n = 0; const hs = c.hs(), real = hs.page.bind(hs); hs.page = async (...x) => { if (++n > 3) throw new Error('x'); return real(...x); };
    const b = await fetchWallet(hs, 'ethereum', me, Date.now() + 5000); expect(b).toMatchObject({ complete: false, scannedTo: 2100 });
    const d = await fetchWallet(c.hs(), 'ethereum', me, Date.now() + 5000, b); expect(d.complete).toBe(true); expect(d.logs.length).toBe(2);
  });
});
