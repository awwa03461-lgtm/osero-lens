import type { Metadata } from 'next';
import { Checker } from '@/components/checker';
export const metadata: Metadata = { title: 'Tag Check', description: 'See which referral code your sUSDS carries and an estimate of your Osero Drops, from the address alone.', robots: { index: false } };
export default function Check() { return <><h1>Tag Check</h1><p className="lead">Two wallets with the same balance can collect different Drops, because the code on the savings decides. Enter an address to see its code on five networks, its history and an estimate of its Drops.</p><Checker /></>; }
