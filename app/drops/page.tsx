import type { Metadata } from 'next';
import Link from 'next/link';
import { Hero } from '@/components/ui';
import { Lab } from '@/components/lab';
import { getMarket } from '@/server/data';
import { SSR_HISTORY } from '@/lib/ssr-history';
export const metadata: Metadata = { title: 'Drops Lab', description: 'Try deposits, withdrawals and places under the published Osero Drops rules.' };
export const revalidate = 600;
export default async function Drops() {
  const now = Math.floor(Date.now() / 1000), m = await getMarket();
  return <><Hero title="Drops Lab" lead="Test an idea before you move money. The Lab applies the published rules to any amount, day and place. Results are estimates by Osero Lens, not official figures."><Link className="pill b" href="/check">Start from your real wallet</Link></Hero>
    <Lab market={m ?? { ssr: SSR_HISTORY, prices: {}, leverage: {}, asOf: now }} now={now} /></>;
}
