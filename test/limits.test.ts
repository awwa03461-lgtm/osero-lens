import { describe, expect, it } from 'vitest';
import { HyperSync, rateWaitMs } from '../src/lib/sources/hypersync';
import { Rpc } from '../src/lib/sources/rpc';
import { NETWORKS } from '../src/lib/registry';

const ok = (b: unknown) => new Response(JSON.stringify(b));
describe('provider limits', () => {
  it('reads the wait from optional headers', () => {
    expect(rateWaitMs(new Headers({ 'x-ratelimit-reset': '12' }))).toBe(13_000); expect(rateWaitMs(new Headers({ 'retry-after': '5' }))).toBe(6000);
    expect(rateWaitMs(new Headers())).toBe(61_000); expect(rateWaitMs(new Headers({ 'x-ratelimit-reset': '1800000010' }), 1_800_000_000_000)).toBe(11_000);
  });
  it('waits through many used-up windows and then goes on', async () => {
    let n = 0, waits = 0;
    const hs = new HyperSync({ token: 't', backoffMs: 1, attempts: 2, waitUntil: Date.now() + 5000, onWait: () => waits++, fetch: (async () => (++n <= 20 ? new Response('', { status: 429 }) : ok({ height: 7 }))) as any });
    expect(await hs.height(NETWORKS.base)).toBe(7); expect(waits).toBe(20);
  });
  it('gives up with status 429 when the time budget ends', async () => {
    const hs = new HyperSync({ token: 't', backoffMs: 1, attempts: 2, waitUntil: Date.now() - 1, fetch: (async () => new Response('', { status: 429 })) as any });
    await expect(hs.height(NETWORKS.base)).rejects.toMatchObject({ status: 429 });
  });
  it('splits a batch for a provider that only takes three calls', async () => {
    const saved = process.env.RPC_URL_TEMPLATE; delete process.env.RPC_URL_TEMPLATE;
    const sizes: number[] = [];
    const rpc = new Rpc({ fetch: (async (u: string, i: any) => { const b = JSON.parse(i.body); if (u.includes('publicnode')) return new Response('{"error":"missing trie node"}', { status: 400 }); sizes.push(b.length); return ok(b.map((r: any) => ({ id: r.id, result: `0x${Number(r.params[0].to).toString(16)}` }))); }) as any });
    const r = await rpc.calls(NETWORKS.unichain, Array.from({ length: 8 }, (_, i) => ({ to: String(i), data: '0x' }))); if (saved) process.env.RPC_URL_TEMPLATE = saved;
    expect(sizes).toEqual([3, 3, 2]); expect(r).toEqual(['0x0', '0x1', '0x2', '0x3', '0x4', '0x5', '0x6', '0x7']);
  });
});
