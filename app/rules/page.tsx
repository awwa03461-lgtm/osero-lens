import type { Metadata } from 'next';
import Link from 'next/link';
import { Out, Section } from '@/components/ui';
import { RULES_1_0, RULES_1_1, type PlaceId } from '@/lib/drops/rules';
import { date } from '@/lib/format';
export const metadata: Metadata = { title: 'Rulebook', description: 'Osero Drops rules 1.0 and 1.1 in plain words, side by side.' };
const PLACES = Object.keys(RULES_1_1.places) as PlaceId[];
const mult = (p: PlaceId) => { const m = RULES_1_1.places[p]; return m.multiplier === 'leverage' ? `Leverage of the day, up to ${m.leverageCap}x` : `${m.multiplier}x`; };
const from = (d: string | null) => (d ? date(d) : 'Does not count');
export const revalidate = 3600;
export default function Rules() {
  return <>
    <h1>Rulebook</h1>
    <p className="lead">How Osero counts Drops, in plain words. Both published versions are kept apart, and Osero Lens applies each one only to the days it covers.</p>
    <Section title="Which version applies" note="Read in full on 30 December 2026.">
      <ul className="time"><li><h3>{date('2026-06-29')}: Season 1 starts</h3><p className="dim">First day that can collect Drops. No end date is set.</p></li><li><h3>{date(RULES_1_0.effectiveFrom)}: version 1.0</h3><p className="dim">First published terms. They also describe the days since 29 June. <Out href={RULES_1_0.url}>Read 1.0</Out></p></li><li className={new Date().toISOString().slice(0, 10) < RULES_1_1.effectiveFrom ? 'next' : undefined}><h3>{date(RULES_1_1.effectiveFrom)}: version 1.1</h3><p className="dim">Changes how Yield+ counts. <Out href={RULES_1_1.url}>Read 1.1</Out></p></li></ul>
    </Section>
    <Section title="What 1.1 changes" note="Everything else stays the same.">
      <table className="stack"><thead><tr><th>Topic</th><th>1.0, until 11 Jan 2027</th><th>1.1, from 12 Jan 2027</th></tr></thead><tbody>
        <tr><td>Yield+ USDC (goUSDC)</td><td data-l="Version 1.0">Counts from 22 Dec 2026</td><td data-l="Version 1.1">Counts from 20 Aug 2026</td></tr>
        <tr><td>Yield+ USDT (goUSDT)</td><td data-l="Version 1.0">Does not count</td><td data-l="Version 1.1">Counts from 20 Aug 2026</td></tr>
        <tr><td>Earlier Yield+ days</td><td data-l="Version 1.0">Not covered</td><td data-l="Version 1.1">Paid as one credit on 12 Jan 2027. Days already counted are not counted twice.</td></tr>
        <tr><td>Accepting the terms</td><td data-l="Version 1.0">One signed message</td><td data-l="Version 1.1">A new signed message. Drops keep counting while you wait, but you cannot see them until you accept.</td></tr>
      </tbody></table>
    </Section>
    <Section title="The formula">
      <p className="state" style={{ fontSize: 'clamp(20px,2.6vw,28px)' }}>Drops per day = average dollars that day × tenure × place multiplier</p>
      <ul><li><strong>Average dollars.</strong> The balance is averaged over the whole UTC day. A deposit at noon counts for half that day.</li><li><strong>$100 minimum.</strong> Below $100 on average across all places and networks, the day collects nothing and tenure pauses. Yield+ counts here without leverage.</li><li><strong>Tenure.</strong> Starts at 1.00x and grows by 0.10 every 30 eligible days, up to 2.00x after {RULES_1_1.eligibleDaysToMax} days. Every deposit has its own clock.</li><li><strong>Newest leaves first.</strong> A withdrawal removes the newest deposit first, so older deposits keep their tenure.</li><li><strong>Moving restarts.</strong> A move to another network or product starts again at 1.00x.</li></ul>
      <p><Link href="/drops">Try it in the Drops Lab</Link></p>
    </Section>
    <Section title="Places that count" note="A higher multiplier is not a sign of lower risk.">
      <table className="stack"><thead><tr><th>Place</th><th>Run by</th><th>Multiplier</th><th>Counts from (1.0)</th><th>Counts from (1.1)</th></tr></thead><tbody>{PLACES.map((p) => { const a = RULES_1_0.places[p], b = RULES_1_1.places[p]; return <tr key={p}><td>{b.label}</td><td data-l="Run by">{b.operator}</td><td data-l="Multiplier">{mult(p)}</td><td data-l="Counts from (1.0)">{from(a.countsFrom)}</td><td data-l="Counts from (1.1)">{from(b.countsFrom)}</td></tr>; })}</tbody></table>
      <p className="dim">sUSDS counts on Ethereum, Base, Arbitrum, Optimism and Unichain. The other places are on Ethereum. The terms exclude Yield+ holders who live in the EEA, the UK or the US.</p>
    </Section>
    <Section title="The Osero tag" note="Why identical balances can collect different Drops.">
      <p>Sky marks savings with the code of the app that was used last. Osero&rsquo;s code is 3000. Savings count only while the latest code on that network is 3000.</p>
      <ul><li>sUSDS that arrives by transfer, exchange or bridge does not count until the wallet uses Osero on that network.</li><li>If you deposit through another app, counting stops there at once and tenure falls to 1.00x over ten days.</li><li>Return within ten days and the remaining tenure is kept.</li></ul>
      <p><Link href="/check">Check which code your wallet carries</Link></p>
    </Section>
    <Section title="Not settled by the text" note="Where the terms leave room, this is what Osero Lens does.">
      <table className="stack"><thead><tr><th>Question</th><th>What Osero Lens does</th></tr></thead><tbody>
        <tr><td>Is the first day 1.0000x or 1.0033x?</td><td data-l="Osero Lens">Uses 1.0000x. The difference is a third of a percent.</td></tr>
        <tr><td>Does a deposit with no code, or code 0, remove the tag?</td><td data-l="Osero Lens">Keeps the tag, and shows a lower estimate for wallets where it matters.</td></tr>
        <tr><td>What was the Yield+ leverage on each day?</td><td data-l="Osero Lens">Rebuilds it from the strategy&rsquo;s Morpho positions. Days that cannot be rebuilt widen the range to 1x to 5x.</td></tr>
        <tr><td>What are the partners&rsquo; terms?</td><td data-l="Osero Lens">They are not public, and partners share the same pool. So no share of the total is shown anywhere.</td></tr>
      </tbody></table>
    </Section>
    <Section title="What Drops are not"><p>Osero&rsquo;s terms call Drops points without monetary value and promise nothing in exchange. This site gives them no dollar value and makes no guess about a reward.</p></Section>
  </>;
}
