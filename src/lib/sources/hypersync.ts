import type { Network } from '../registry';

export interface RawLog { block: number; ts: number; logIndex: number; tx: string; address: string; topics: string[]; data: string }
export interface LogFilter { address: string[]; topics: string[][] }
export interface LogPage { logs: RawLog[]; nextBlock: number; height: number }

export class SourceError extends Error {
  constructor(message: string, readonly retryable: boolean, readonly status?: number) { super(message); this.name = 'SourceError'; }
}
const num = (v: unknown): number => {
  const n = typeof v === 'string' ? Number(v) : (v as number);
  if (!Number.isSafeInteger(n)) throw new SourceError(`HyperSync returned an unreadable number: ${String(v)}`, false);
  return n;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface HyperSyncOptions { token: string; fetch?: typeof fetch; attempts?: number; timeoutMs?: number; backoffMs?: number; /** Keep waiting for a used-up rate budget until this moment (ms). Default: do not wait. */ waitUntil?: number; onWait?: (seconds: number) => void; baseUrl?: (n: Network) => string }

/** The budget is counted per 60 seconds. Headers are optional, so a full window is the fallback. */
export function rateWaitMs(h: Headers, now = Date.now()): number {
  for (const k of ['retry-after', 'x-ratelimit-reset']) {
    const v = Number(h.get(k) ?? NaN);
    if (Number.isFinite(v) && v >= 0) return Math.min(65_000, Math.max(1000, (v > 1e9 ? v * 1000 - now : v * 1000) + 1000));
  }
  return 61_000;
}

/** Reads event logs. Each page states how far it got, so a caller can stop anywhere and continue later. */
export class HyperSync {
  constructor(private readonly o: HyperSyncOptions) {}
  private url(n: Network) { return this.o.baseUrl?.(n) ?? process.env.HYPERSYNC_URL_TEMPLATE?.replace('{chain}', n.id) ?? n.hypersync; }

  private async request(url: string, init: RequestInit): Promise<any> {
    const attempts = this.o.attempts ?? 6;
    let last: unknown;
    for (let i = 0, waited = false; i < attempts; i++) {
      if (i && !waited) await sleep((this.o.backoffMs ?? 800) * 2 ** (i - 1));
      waited = false;
      try {
        const res = await (this.o.fetch ?? fetch)(url, { ...init, signal: AbortSignal.timeout(this.o.timeoutMs ?? 45_000), cache: 'no-store' });
        if (res.ok) return await res.json();
        if (res.status === 401 || res.status === 403) throw new SourceError('HyperSync refused the API token', false, res.status);
        if (res.status === 429 && this.o.waitUntil) {
          const ms = this.o.backoffMs === 1 ? 1 : rateWaitMs(res.headers);
          if (Date.now() + ms < this.o.waitUntil) { this.o.onWait?.(Math.round(ms / 1000)); await sleep(ms); i--; waited = true; continue; }
        }
        const retryable = res.status === 429 || res.status >= 500;
        throw new SourceError(`HyperSync answered ${res.status}`, retryable, res.status);
      } catch (e) {
        if (e instanceof SourceError && !e.retryable) throw e;
        last = e;
      }
    }
    throw last instanceof SourceError ? last : new SourceError(`HyperSync is unreachable: ${(last as Error)?.message ?? 'unknown error'}`, true);
  }
  async height(n: Network): Promise<number> {
    return num((await this.request(`${this.url(n)}/height`, { headers: { authorization: `Bearer ${this.o.token}` } })).height);
  }
  async page(n: Network, from: number, to: number, filters: LogFilter[]): Promise<LogPage> {
    const body = await this.request(`${this.url(n)}/query`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${this.o.token}` },
      body: JSON.stringify({
        from_block: from, to_block: to, logs: filters,
        field_selection: {
          block: ['number', 'timestamp'],
          log: ['block_number', 'log_index', 'transaction_hash', 'address', 'data', 'topic0', 'topic1', 'topic2', 'topic3'],
        },
      }),
    });
    const batches: any[] = Array.isArray(body.data) ? body.data : [body.data ?? {}];
    const times = new Map<number, number>();
    for (const b of batches) for (const x of b.blocks ?? []) times.set(num(x.number), num(x.timestamp));
    const logs: RawLog[] = [];
    for (const b of batches) for (const l of b.logs ?? []) {
      const block = num(l.block_number), ts = times.get(block);
      if (ts === undefined) throw new SourceError(`HyperSync sent a log without its block time (block ${block})`, false);
      logs.push({ block, ts, logIndex: num(l.log_index), tx: l.transaction_hash, address: String(l.address).toLowerCase(), topics: [l.topic0, l.topic1, l.topic2, l.topic3].filter(Boolean), data: l.data ?? '0x' });
    }
    const nextBlock = Math.min(num(body.next_block), to);
    if (nextBlock <= from) throw new SourceError(`HyperSync did not advance past block ${from}`, true);
    logs.sort((a, b) => a.block - b.block || a.logIndex - b.logIndex);
    return { logs, nextBlock, height: num(body.archive_height ?? 0) };
  }
}
