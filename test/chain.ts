/** A small in-memory chain that answers like HyperSync and like a JSON-RPC node. Test use only. */
import { NETWORKS, type Network } from '../src/lib/registry';
import { TOPIC, pad } from '../src/lib/sources/events';
import { HyperSync, type RawLog } from '../src/lib/sources/hypersync';
import { Rpc } from '../src/lib/sources/rpc';

const w = (v: bigint | number) => BigInt(v).toString(16).padStart(64, '0');
export const addr = (n: number) => `0x${n.toString(16).padStart(40, '0')}`;
export const ZERO = addr(0);
export const E18 = 10n ** 18n;

export class FakeChain {
  logs = new Map<string, RawLog[]>(); height = 5000; t0 = Date.parse('2026-01-01T00:00:00Z') / 1000; perBlock = 3600; pageBlocks = 700;
  failNext = 0; requests = 0; private tx = 0;
  time = (b: number) => this.t0 + (b - 100) * this.perBlock;
  private add(n: Network, block: number, tx: string, address: string, topics: string[], data: string) {
    const list = this.logs.get(n.id) ?? []; this.logs.set(n.id, list);
    list.push({ block, ts: this.time(block), logIndex: list.filter((l) => l.block === block).length, tx, address: address.toLowerCase(), topics, data });
  }
  transfer(n: Network, block: number, from: string, to: string, shares: bigint, tx = `0x${(++this.tx).toString(16).padStart(64, '0')}`) {
    this.add(n, block, tx, n.susds, [TOPIC.transfer, pad(from), pad(to)], `0x${w(shares)}`); return tx;
  }
  deposit(n: Network, block: number, wallet: string, usd: number, code: number, shares = BigInt(Math.round(usd)) * E18) {
    const tx = this.transfer(n, block, n.id === 'ethereum' ? ZERO : n.psm!, wallet, shares);
    if (n.id === 'ethereum') this.add(n, block, tx, n.susds, [TOPIC.referral, `0x${w(code)}`, pad(wallet)], `0x${w(BigInt(Math.round(usd)) * E18)}${w(shares)}`);
    else this.add(n, block, tx, n.psm!, [TOPIC.psmSwap, pad(n.usdc), pad(n.susds), pad(wallet)], `0x${w(1)}${w(BigInt(Math.round(usd * 1e6)))}${w(shares)}${w(code)}`);
  }
  file(block: number, ssr: bigint) { this.add(NETWORKS.ethereum, block, '0xfile', NETWORKS.ethereum.susds, [TOPIC.file, `0x${'737372'.padEnd(64, '0')}`], `0x${w(ssr)}`); }
  select(n: Network, from: number, to: number, filters: any[]) {
    return (this.logs.get(n.id) ?? []).filter((l) => l.block >= from && l.block < to && filters.some((f) => f.address.includes(l.address) && f.topics.every((t: string[] | null, i: number) => !t?.length || t.includes(l.topics[i]!))));
  }
  private net(url: string) { return Object.values(NETWORKS).find((n) => url.includes(`/${n.id}`))!; }
  fetch = (async (input: any, init: any) => {
    this.requests++;
    const url = String(input), n = this.net(url), json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
    if (this.failNext > 0) { this.failNext--; return json({}, 503); }
    if (url.endsWith('/height')) return json({ height: this.height });
    const body = JSON.parse(init.body);
    if (url.endsWith('/query')) {
      const next = Math.min(body.from_block + this.pageBlocks, body.to_block), logs = this.select(n, body.from_block, next, body.logs);
      return json({ data: [{ blocks: [...new Set(logs.map((l) => l.block))].map((b) => ({ number: b, timestamp: `0x${this.time(b).toString(16)}` })), logs: logs.map((l) => ({ block_number: l.block, log_index: l.logIndex, transaction_hash: l.tx, address: l.address, data: l.data, topic0: l.topics[0], topic1: l.topics[1] ?? null, topic2: l.topics[2] ?? null, topic3: l.topics[3] ?? null })) }], next_block: next, archive_height: this.height });
    }
    const answer = (r: any) => {
      if (r.method === 'eth_blockNumber') return `0x${this.height.toString(16)}`;
      if (r.method === 'eth_getBlockByNumber') return { timestamp: `0x${this.time(Number(r.params[0])).toString(16)}` };
      if (r.method === 'eth_getCode') return '0x';
      if (r.method === 'eth_getLogs') { const f = r.params[0]; return this.select(n, Number(f.fromBlock), Number(f.toBlock) + 1, [{ address: [f.address], topics: f.topics }]).map((l) => ({ address: l.address, topics: l.topics, data: l.data, blockNumber: `0x${l.block.toString(16)}`, logIndex: `0x${l.logIndex.toString(16)}`, transactionHash: l.tx })); }
      const [c, tag] = r.params, a = `0x${c.data.slice(-40)}`, max = tag === 'latest' ? Infinity : Number(tag);
      let v = 0n; for (const l of this.logs.get(n.id) ?? []) if (l.topics[0] === TOPIC.transfer && l.address === c.to.toLowerCase() && l.block <= max) { if (l.topics[2] === pad(a)) v += BigInt(l.data); if (l.topics[1] === pad(a)) v -= BigInt(l.data); }
      return `0x${w(v)}`;
    };
    return json(body.map((r: any) => ({ id: r.id, result: answer(r) })));
  }) as typeof fetch;
  hs = () => new HyperSync({ token: 't', fetch: this.fetch, attempts: 2, backoffMs: 1, baseUrl: (n) => `http://hs/${n.id}` });
  rpc = () => { process.env.RPC_URL_TEMPLATE = 'http://rpc/{chain}'; return new Rpc({ fetch: this.fetch }); };
}
