import Link from 'next/link';
import { Section } from './ui';
import { RULES_1_1 } from '@/lib/drops/rules';
export const HowCounted = () => <Section title="How Drops are counted"><p className="formula">Drops per day = average dollars that day × tenure × place multiplier</p>
  <ul><li>At least $100 on average over the UTC day, across all places</li><li>Tenure: 1 + counted days ÷ {RULES_1_1.eligibleDaysToMax}, at most 2.00×</li><li>Withdrawals take the newest deposit first</li><li>Terms 1.0 and 1.1, each only for the days it covers</li></ul>
  <p className="links"><Link href="/rules">Read the Rulebook</Link><Link href="/method">How estimates are tested</Link></p></Section>;
