import { NextResponse, type NextRequest } from 'next/server';
import { HyperSync } from '@/lib/sources/hypersync';
import { NETWORK_IDS, NETWORKS } from '@/lib/registry';
import type { NetworkId } from '@/lib/drops/rules';
import { buildWalletReport, fetchWallet, type NetworkLogs } from '@/lib/wallet';
import { getMarket } from '@/server/data';
import { siteDb } from '@/server/db';
import { allow } from '@/server/limit';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';
const FRESH_MS = 5 * 60_000;
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });

/** The address travels in the request body, so it never lands in URLs or access logs. */
export async function POST(req: NextRequest) {
  if (!allow(req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local')) return reply({ error: 'Too many checks from this connection. Wait a minute and check again.' }, 429);
  let address: unknown;
  try { address = JSON.parse((await req.text()).slice(0, 200)).address; } catch { /* handled below */ }
  if (typeof address !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(address)) return reply({ error: 'Enter a full wallet address: 0x followed by 40 characters.' }, 400);
  const token = process.env.ENVIO_API_TOKEN;
  if (!token) return reply({ error: 'Tag Check is not connected to its data source yet.' }, 503);
  const market = await getMarket();
  if (!market) return reply({ error: 'The savings rate history is not loaded yet. Tag Check opens after the first sync.' }, 503);

  const wallet = address.toLowerCase(), deadline = Date.now() + 45_000, hs = new HyperSync({ token, attempts: 2, timeoutMs: 20_000, waitUntil: deadline });
  const cached = new Map<number, NetworkLogs & { at: number }>(), db = await siteDb()?.catch(() => null);
  if (db) for (const r of await db.q('select chain_id, scanned_to, logs, complete, updated_at from lookup_cache where wallet = $1', [wallet]).catch(() => [])) cached.set(r.chain_id, { logs: r.logs, scannedTo: Number(r.scanned_to), complete: r.complete, at: new Date(r.updated_at).getTime() });
  const parts = await Promise.all(NETWORK_IDS.map(async (id) => {
    const chainId = NETWORKS[id].chainId, old = cached.get(chainId);
    if (old?.complete && Date.now() - old.at < FRESH_MS) return [id, old] as const;
    const got = await fetchWallet(hs, id, wallet, deadline, old);
    if (db && got.scannedTo > 0) await db.q('insert into lookup_cache (chain_id, wallet, scanned_to, logs, complete) values ($1,$2,$3,$4::text::jsonb,$5) on conflict (chain_id, wallet) do update set scanned_to = excluded.scanned_to, logs = excluded.logs, complete = excluded.complete, updated_at = now()', [chainId, wallet, got.scannedTo, JSON.stringify(got.logs), got.complete]).catch(() => {});
    return [id, got] as const;
  }));
  // The engine counts up to this moment; the market snapshot can be an hour older and its last rate is carried on.
  const report = buildWalletReport(wallet, Object.fromEntries(parts) as Record<NetworkId, NetworkLogs>, { ...market, asOf: Math.floor(Date.now() / 1000) });
  return reply(report);
}
