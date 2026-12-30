import type { Metadata } from 'next';
import Link from 'next/link';
import { Lab } from '@/components/lab';
import { getMarket } from '@/server/data';
import { SSR_HISTORY } from '@/lib/ssr-history';
export const metadata: Metadata = { title: 'Drops Lab', description: 'Try deposits, withdrawals and places under the published Osero Drops rules.' };
export const revalidate = 600;
export default async function Drops() {
  const now = Math.floor(Date.now() / 1000), m = await getMarket();
  return <><h1>Drops Lab</h1><p className="lead">Test an idea before you move money. The Lab applies the published rules to any amount, day and place. Results are estimates by Osero Lens, not official figures.</p><p style={{ marginTop: 14 }}><Link href="/check">Already saving? Start from your real wallet</Link></p>
    <Lab market={m ?? { ssr: SSR_HISTORY, prices: {}, leverage: {}, asOf: now }} now={now} /></>;
}
