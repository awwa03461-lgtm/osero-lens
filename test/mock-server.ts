/** Local stand-in for HyperSync and RPC, for end-to-end tests without network. Invented wallets, never deployed. */
import { createServer } from 'node:http';
import { NETWORKS, NETWORK_IDS, FOUNDRY as F, VAULT_PLACES, MORPHO, YIELD_STRATEGY } from '../src/lib/registry';
import { SusdsRate, type SsrChange } from '../src/lib/valuation';
import { TOPIC, pad } from '../src/lib/sources/events';
import { FakeChain, addr, ZERO } from './chain';
import ssr from './fixtures/ssr.json';

const c = new FakeChain(), rate = new SusdsRate(ssr.events.map((e): SsrChange => [e[0] as number, `0x${e[1]}`]));
c.height = 100 + Math.floor((Date.now() / 1000 - c.t0) / 3600) + 20; c.pageBlocks = 2500;
let seed = 42; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const block = (d: string) => 100 + Math.floor((Date.parse(`${d}T09:00:00Z`) / 1000 - c.t0) / 3600), w = (v: bigint | number) => BigInt(v).toString(16).padStart(64, '0');
const shares = (usd: number, b: number) => BigInt(Math.round((usd / rate.at(c.time(b))) * 1e6)) * 10n ** 12n;
const eth = NETWORKS.ethereum, push = (n: any, b: number, a: string, topics: string[], data: string, tx = `0x${(b * 7919).toString(16).padStart(64, '0')}`) => { const l = c.logs.get(n.id) ?? []; c.logs.set(n.id, l); l.push({ block: b, ts: c.time(b), logIndex: l.filter((x) => x.block === b).length, tx, address: a.toLowerCase(), topics, data }); };
ssr.events.forEach((e, i) => { c.file(i + 1, BigInt(`0x${e[1]}`)); c.logs.get('ethereum')!.at(-1)!.ts = e[0] as number; });
const realTime = c.time; c.time = (b) => (b <= 20 ? (ssr.events[b - 1]?.[0] as number ?? realTime(b)) : realTime(b));
const head = c.height - 200;
for (let i = 0; i < 90; i++) {
  const me = addr(0x5000 + i), n = NETWORKS[NETWORK_IDS[[0, 0, 0, 1, 1, 2, 3, 4][Math.floor(rnd() * 8)]!]!]; let b = block('2026-04-15') + Math.floor(rnd() ** 0.7 * (head - block('2026-04-15'))), have = 0;
  for (let k = 0; k < 1 + rnd() * 5 && b < head; k++) { if (have > 200 && rnd() < 0.35) { const out = have * (0.3 + rnd() * 0.7); c.transfer(n, b, me, n.id === 'ethereum' ? ZERO : n.psm!, shares(out, b)); have -= out; } else { const usd = Math.round(10 ** (2 + rnd() * 3.2)); c.deposit(n, b, me, usd, rnd() < 0.06 ? 3417 : 3000, shares(usd, b)); have += usd; } b += Math.floor(24 + rnd() * 900); }
}
const me = '0x00000000000000000000000000000000deadbeef', at = block;
c.transfer(eth, at('2026-05-02'), addr(7), me, shares(300, at('2026-05-02')));
c.deposit(eth, at('2026-07-03'), me, 4000, 3000, shares(4000, at('2026-07-03')));
c.deposit(NETWORKS.base, at('2026-08-11'), me, 2500, 3000, shares(2500, at('2026-08-11')));
c.transfer(eth, at('2026-09-20'), me, ZERO, shares(1500, at('2026-09-20')));
c.deposit(eth, at('2026-10-14'), me, 6000, 3000, shares(6000, at('2026-10-14')));
c.deposit(NETWORKS.arbitrum, at('2026-11-05'), me, 900, 3417, shares(900, at('2026-11-05')));
const go = VAULT_PLACES[0]!.token; push(eth, at('2026-10-20'), go, [TOPIC.transfer, pad(ZERO), pad(me)], `0x${w(1200n * 10n ** 18n)}`);
const yv = VAULT_PLACES[2]!.token; push(eth, at('2026-12-10'), yv, [TOPIC.vaultDeposit, pad(me), pad(me)], `0x${w(1127n * 10n ** 18n)}${w(1000n * 10n ** 18n)}`); push(eth, at('2026-12-10'), yv, [TOPIC.transfer, pad(ZERO), pad(me)], `0x${w(1000n * 10n ** 18n)}`);
const s = pad(YIELD_STRATEGY), mk = pad('0x1'); push(eth, at('2026-08-13'), MORPHO, [TOPIC.morphoSupplyCollateral, mk, s, s], `0x${w(69422n * 10n ** 18n)}`); push(eth, at('2026-08-13'), MORPHO, [TOPIC.morphoBorrow, mk, s, s], `0x${s.slice(2)}${w(61554409265n)}${w(57095123456789012n)}`);
const usds = (d: string, from: string, to: string, v: number) => push(eth, at(d), F.usds, [TOPIC.transfer, pad(from), pad(to)], `0x${w(BigInt(v) * 10n ** 18n)}`), usdcB = (d: string, from: string, to: string, v: number) => push(NETWORKS.base, at(d), F.usdcBase, [TOPIC.transfer, pad(from), pad(to)], `0x${w(BigInt(v) * 10n ** 6n)}`);
usds('2026-12-11', F.proxyEthereum, F.testFacility, 5e6); usds('2026-12-23', F.proxyEthereum, F.testFacilityProxy, 5e6);
[['2026-11-24', 1e7], ['2026-11-30', 1e7], ['2026-12-04', 1.2e7], ['2026-12-16', 7.9e6]].forEach(([d, v]) => { usdcB(d as string, ZERO, F.proxyBase, v as number); usdcB(d as string, F.proxyBase, F.vaultBase, v as number); });
// Contract answers as read from the public chain on 30 December 2026, rounded.
const E18 = 10n ** 18n, RAD = 10n ** 45n, fixed: Record<string, string> = {
  [`${F.vat}:d9638d36`]: `0x${w(50_066_540n * E18)}${w(10n ** 27n)}${w(10n ** 27n)}${w(200_000_000n * RAD)}${w(0)}`, [`${F.autoLine}:d9638d36`]: `0x${w(500_000_000n * RAD)}${w(150_000_000n * RAD)}${w(86400)}${w(0)}${w(0)}`,
  [`${F.usds}:${F.testFacility}`]: w(5_000_000n * E18), [`${F.usds}:${F.testFacilityProxy}`]: w(5_000_000n * E18), [`${F.usds}:${F.proxyEthereum}`]: w(68n * E18), [`${F.usdcEthereum}:${F.proxyEthereum}`]: w(0), [`${F.usdcBase}:${F.proxyBase}`]: w(0),
  [`${F.vaultBase}:${F.proxyBase}`]: w(39_900_000n * E18), [`${F.vaultEthereum}:${F.proxyEthereum}`]: w(26_900n * E18), [`${F.vaultBase}:07a2d13a`]: w(40_180_000_000_000n), [`${F.vaultEthereum}:07a2d13a`]: w(27_000_000_000n),
  [`${eth.susds}:03607ceb`]: w(BigInt(`0x${ssr.events.at(-1)![1]}`)), [`${eth.susds}:01e1d114`]: w(3_500_000_000n * E18), [`${eth.susds}:07a2d13a`]: w(1_121_000_000_000_000_000n), [`${go}:18160ddd`]: w(35_100n * E18), [`${VAULT_PLACES[1]!.token}:18160ddd`]: w(13_092n * E18), [`${yv}:01e1d114`]: w(25_100_000n * E18), [`${VAULT_PLACES[3]!.token}:01e1d114`]: w(9_800n * E18),
};
const look = new Map(Object.entries(fixed).map(([k, v]) => [k.toLowerCase(), v.startsWith('0x') ? v : `0x${v}`]));
createServer(async (req, res) => {
  let raw = ''; for await (const x of req) raw += x; const body = raw ? JSON.parse(raw) : null;
  if (Array.isArray(body)) {
    const out: any[] = [], rest: any[] = [];
    for (const r of body) { const p = r.params?.[0], to = p?.to?.toLowerCase(), hit = r.method === 'eth_call' ? look.get(`${to}:${p.data.slice(2, 10)}`) ?? look.get(`${to}:0x${p.data.slice(-40)}`) : undefined; if (hit) out.push({ id: r.id, result: hit }); else rest.push(r); }
    if (rest.length) out.push(...(await (await c.fetch(`http://x${req.url}`, { body: JSON.stringify(rest) } as any)).json()));
    res.end(JSON.stringify(out));
  } else { const r = await c.fetch(`http://x${req.url}`, { body: raw } as any); res.statusCode = r.status; res.end(await r.text()); }
}).listen(4010, '127.0.0.1', () => console.log('mock ready'));
