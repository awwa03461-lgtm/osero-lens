import { getCapital, getDebtHistory, getDrift, getFoundry, getMovements } from '@/server/data';
import { MIN_GROUP } from '@/lib/capital';
type Cell = string | number | null | undefined;
const cell = (v: Cell) => { if (v === null || v === undefined) return ''; const s = typeof v === 'number' ? String(Math.round(v * 1e6) / 1e6) : v; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const csv = (head: string[], rows: Cell[][]) => [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';

/** Aggregates only. There is no export of wallets. */
const FILES: Record<string, () => Promise<string | null>> = {
  'capital-daily': async () => { const c = await getCapital(); return c.ok ? csv(['day', 'network', 'attributed_usd', 'tagged_balance_usd', 'deposits_usd', 'deposit_count', 'withdrawn_usd', 'sent_out_usd', 'left_for_other_code_usd', 'returned_from_other_code_usd'], c.value.days.map((d) => [d.day, d.network, d.attributed, d.tagged, d.deposits, d.depositCount, d.withdrawn, d.sent, d.retaggedOut, d.retaggedIn])) : null; },
  'wallets-daily': async () => { const c = await getCapital(); return c.ok ? csv(['day', 'new_wallets', 'wallets_ever', 'wallets_with_100_usd'], c.value.users.map((d) => [d.day, d.newWallets, d.everWallets, d.activeWallets])) : null; },
  retention: async () => { const c = await getCapital(); return c.ok ? csv(['first_deposit_month', 'wallets', 'days_later', 'old_enough', 'still_100_usd'], c.value.cohorts.flatMap((x) => Object.entries(x.kept).map(([k, v]) => [x.month, x.wallets, k, v?.eligible, v && v.eligible >= MIN_GROUP ? v.stayed : null]))) : null; },
  codes: async () => { const c = await getCapital(); return c.ok ? csv(['referral_code', 'holder', 'deposits_usd', 'deposit_count', 'wallets'], c.value.codes.map((x) => [x.code, x.label, x.deposits, x.count, x.wallets])) : null; },
  'foundry-now': async () => { const f = await getFoundry(); return f.ok ? csv(['read_at', 'place', 'network', 'usd', 'vault_shares', 'address'], f.value.places.map((p) => [new Date(f.asOf * 1000).toISOString(), p.label, p.network, p.usd, p.shares, p.address])) : null; },
  'foundry-daily': async () => { const d = await getDebtHistory(); return d.length ? csv(['day', 'debt_usds', 'ceiling_usds', 'placed_usd'], d.map((x) => [x.day, x.debt, x.line, x.placed])) : null; },
  'foundry-transfers': async () => { const m = await getMovements(); return m.ok ? csv(['time', 'network', 'direction', 'asset', 'amount_usd', 'counterparty', 'address', 'transaction'], m.value.moves.map((x) => [new Date(x.ts * 1000).toISOString(), x.network, x.out ? 'out' : 'in', x.asset, x.usd, x.label, x.party, x.tx])) : null; },
  drift: async () => csv(['topic', 'documented', 'observed', 'status', 'page', 'page_read_on'], (await getDrift()).rows.map((r) => [r.topic, r.documented, r.observed, r.status, r.source.url, r.readAt])),
};
export async function GET(_: Request, { params }: { params: Promise<{ name: string }> }) {
  const name = (await params).name.replace(/\.csv$/, ''), make = Object.hasOwn(FILES, name) ? FILES[name] : undefined;
  if (!make) return new Response('No such file.\n', { status: 404 });
  const body = await make();
  if (body === null) return new Response('Not available yet.\n', { status: 503, headers: { 'retry-after': '3600' } });
  return new Response(body, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="osero-lens-${name}.csv"`, 'cache-control': 'public, max-age=600' } });
}
