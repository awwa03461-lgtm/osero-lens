import type { Network } from '../registry';
import { SourceError } from './hypersync';

const strip = (a: string) => a.toLowerCase().replace(/^0x/, '').padStart(64, '0');
export const call = {
  balanceOf: (a: string) => `0x70a08231${strip(a)}`,
  convertToAssets: (v: bigint) => `0x07a2d13a${v.toString(16).padStart(64, '0')}`,
  totalAssets: () => '0x01e1d114',
  ilks: (ilk: string) => `0xd9638d36${strip(ilk)}`,
  ssr: () => '0x03607ceb',
};
export const uint = (hex: string, i = 0): bigint => {
  const w = hex.slice(2 + i * 64, 2 + (i + 1) * 64);
  if (w.length !== 64) throw new SourceError('The node returned an empty answer', false);
  return BigInt(`0x${w}`);
};
type Req = { method: string; params: unknown[] };

/** Read-only JSON-RPC with fallback between providers. There is no method here that could send a transaction. */
const READ_ONLY = new Set(['eth_call', 'eth_blockNumber', 'eth_getBlockByNumber', 'eth_getLogs', 'eth_getCode', 'eth_chainId']);
type Filter = { address: string; topics: (string[] | null)[] };
/** Free endpoints cap the blocks per log request. 500 is a careful start; a refusal halves it. */
const logSpan = (url: string) => (/drpc\.org/.test(url) ? 100 : /publicnode\.com/.test(url) || process.env.RPC_URL_TEMPLATE ? 1000 : 500);
const TOO_WIDE = /ranges? over|block range|blocks range|range is too|too many (results|logs|blocks)|more than \d+ (results|logs)/i;
const BUSY = /limit reached|rate.?limit|too many requests|request timeout|timed? ?out|answered (408|429|5\d\d)|capacity|fetch failed/i;
export class Rpc {
  private readonly spans = new Map<string, number>();
  private readonly refused = new Map<string, number>();
  constructor(private readonly o: { fetch?: typeof fetch; timeoutMs?: number; batch?: number; pauseMs?: number } = {}) {}
  urls(n: Network): string[] {
    const own = process.env[n.rpcEnv]; const t = process.env.RPC_URL_TEMPLATE;
    return t ? [t.replace('{chain}', n.id)] : [...(own ? [own] : []), ...n.rpc];
  }
  async many(n: Network, reqs: Req[]): Promise<any[]> {
    for (const r of reqs) if (!READ_ONLY.has(r.method)) throw new SourceError(`${r.method} is not a read-only method`, false);
    const out: any[] = [], size = this.o.batch ?? 50;
    for (let i = 0; i < reqs.length; i += size) out.push(...(await this.batch(n, reqs.slice(i, i + size))));
    return out;
  }
  private async batch(n: Network, reqs: Req[]): Promise<any[]> {
    const seen = new Map<string, string>();
    for (let round = 0; round < 2; round++) for (const url of this.urls(n)) {
      try {
        // Free endpoints accept different batch sizes; a large request is split to fit each one.
        const size = /drpc\.org/.test(url) ? 3 : /publicnode\.com/.test(url) || process.env.RPC_URL_TEMPLATE ? reqs.length : 10, out: any[] = [];
        for (let i = 0; i < reqs.length; i += size) out.push(...(await this.send(url, reqs.slice(i, i + size))));
        return out;
      } catch (e) { seen.set(new URL(url).hostname, (e as Error).message.slice(0, 90)); }
    }
    throw new SourceError(`${n.label} nodes failed (${[...seen].map(([h, m]) => `${h}: ${m}`).join('; ') || 'none configured'})`, true);
  }
  private async send(url: string, reqs: Req[]): Promise<any[]> {
    const res = await (this.o.fetch ?? fetch)(url, {
      method: 'POST', headers: { 'content-type': 'application/json' }, cache: 'no-store', signal: AbortSignal.timeout(this.o.timeoutMs ?? 15_000),
      body: JSON.stringify(reqs.map((r, id) => ({ jsonrpc: '2.0', id, ...r }))),
    });
    if (!res.ok) throw new Error(`answered ${res.status} ${(await res.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 200)}`.trim());
    const body = await res.json();
    const byId = new Map<number, any>((Array.isArray(body) ? body : [body]).map((x: any) => [Number(x.id), x]));
    const results = reqs.map((_, id) => byId.get(id));
    const bad = results.find((r) => !r || r.error || r.result === undefined || r.result === null);
    if (bad !== undefined || results.some((r) => !r)) throw new Error(bad?.error?.message ?? 'returned an incomplete batch');
    return results.map((r) => r.result);
  }
  /**
   * Event logs of a block range, both ends included. The whole range comes from one provider, read in pieces that
   * provider accepts. A busy provider is asked again after a pause; one that keeps refusing is left for the next.
   */
  async logs(n: Network, f: Filter, from: number, to: number, deadline = Infinity): Promise<any[]> {
    const seen: string[] = [], pause = this.o.pauseMs ?? 1000;
    for (const url of this.urls(n)) {
      const host = new URL(url).hostname, out: any[] = [];
      if ((this.refused.get(url) ?? 0) >= 3) { seen.push(`${host}: skipped after three refusals`); continue; }
      let at = from, tries = 0, failure = '';
      while (at <= to) {
        const span = this.spans.get(url) ?? logSpan(url), end = Math.min(to, at + span - 1);
        try {
          out.push(...(await this.send(url, [{ method: 'eth_getLogs', params: [{ ...f, fromBlock: `0x${at.toString(16)}`, toBlock: `0x${end.toString(16)}` }] }]))[0]);
          at = end + 1; tries = 0;
        } catch (e) {
          const m = (e as Error).message;
          if (TOO_WIDE.test(m) && span > 10) { this.spans.set(url, Math.max(10, Math.floor(Math.min(span, end - at + 1) / 2))); continue; }
          const wait = pause * 2 ** tries;
          if (BUSY.test(m) && tries < 5 && Date.now() + wait < deadline) { tries++; await new Promise((r) => setTimeout(r, wait)); continue; }
          failure = m.slice(0, 160); break;
        }
      }
      if (!failure) { this.refused.delete(url); return out; }
      this.refused.set(url, (this.refused.get(url) ?? 0) + 1); seen.push(`${host}: ${failure}`);
    }
    throw new SourceError(`${n.label} nodes failed (${seen.join('; ') || 'none configured'})`, true);
  }
  async one(n: Network, method: string, params: unknown[]): Promise<any> { return (await this.many(n, [{ method, params }]))[0]; }
  calls(n: Network, items: { to: string; data: string }[], block: number | 'latest' = 'latest'): Promise<string[]> {
    const tag = block === 'latest' ? 'latest' : `0x${block.toString(16)}`;
    return this.many(n, items.map((c) => ({ method: 'eth_call', params: [c, tag] })));
  }
  async blockNumber(n: Network): Promise<number> { return Number(await this.one(n, 'eth_blockNumber', [])); }
  async blockTime(n: Network, block: number): Promise<number> { return Number((await this.one(n, 'eth_getBlockByNumber', [`0x${block.toString(16)}`, false])).timestamp); }
  /** First block at or after a moment. */
  async blockAt(n: Network, ts: number): Promise<number> {
    let lo = 1, hi = await this.blockNumber(n);
    if ((await this.blockTime(n, hi)) < ts) return hi;
    while (lo < hi) { const m = Math.floor((lo + hi) / 2); if ((await this.blockTime(n, m)) < ts) lo = m + 1; else hi = m; }
    return lo;
  }
}
