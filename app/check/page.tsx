import type { Metadata } from 'next';
import { Checker } from '@/components/checker';
export const metadata: Metadata = { title: 'Tag Check', description: 'See which referral code your sUSDS carries and an estimate of your Osero Drops, from the address alone.', robots: { index: false } };
export default function Check() { return <Checker><h1>Tag Check</h1><p className="lead">Check which code a wallet&rsquo;s savings carry, estimate its Drops, and see what each deposit, network and product adds.</p></Checker>; }
