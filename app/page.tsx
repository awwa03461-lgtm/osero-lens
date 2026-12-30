import Link from 'next/link';
import { AsOf, Csv, Fig, NotYet, Out, Section } from '@/components/ui';
import { FundsBar } from '@/components/trail';
import { getCapital, getDrift, getFoundry, getSurroundings } from '@/server/data';
import { compact, date, full, pct, usd } from '@/lib/format';
import { RULES_1_1 } from '@/lib/drops/rules';
export const revalidate = 600;

export default async function Overview() {
  const [foundry, capital, around, drift] = await Promise.all([getFoundry(), getCapital(), getSurroundings(), getDrift()]);
  const f = foundry.ok ? foundry.value : null, c = capital.ok ? capital.value : null, a = around.ok ? around.value : null;
  const at = (id: string) => f!.places.find((p) => p.id === id)!.usd, started = new Date().toISOString().slice(0, 10) >= RULES_1_1.effectiveFrom, differs = drift.rows.filter((r) => r.status === 'differs').length;
  return <>
    <h1 className="vh">Osero at a glance</h1>
    {f ? <p className="state">Osero&rsquo;s Foundry has borrowed <Fig>{compact(f.debt)} USDS</Fig> from Sky. <Fig>{usd(at('base-vault'))}</Fig> of it sits in one lending vault on Base, <Fig>{usd(at('test-facility') + at('test-proxy'))}</Fig> in a Sky test facility and <Fig>{usd(at('ethereum-vault') + at('idle'))}</Fig> on Ethereum or not placed.</p>
      : <p className="state">Osero&rsquo;s Foundry funds are <NotYet />. {!foundry.ok && foundry.reason}</p>}
    {c ? <p className="state">Savers who used the Osero code hold <Fig kind="estimated">{usd(c.totals.attributed)}</Fig> across <Fig kind="estimated">{full(c.totals.walletsActive)}</Fig> wallets with $100 or more.</p>
      : <p className="state">Capital brought in by the Osero code is <NotYet />.</p>}
    {f && <AsOf at={foundry.ok ? foundry.asOf : 0}><Link href="/method">How numbers are checked</Link></AsOf>}
    {!c && <p className="small dim" style={{ marginTop: 12 }}>{!capital.ok && capital.reason} It appears after every publishing check passes. <Link href="/capital">See the checks</Link></p>}
    {f && <div style={{ marginTop: 36 }}><FundsBar state={f} /></div>}

    <Section title="Three layers, never added up" note="Osero, its partners and Sky each run their own products. A Sky-wide total is not Osero&rsquo;s total.">
      <table className="stack"><thead><tr><th>What</th><th className="r">Now</th><th>What it means</th></tr></thead>
        <tbody>
          <tr className="grp"><th colSpan={3}>Osero</th></tr>
          <tr><td>Foundry debt to Sky</td><td className="r">{f ? <Fig>{full(f.debt)} USDS</Fig> : <NotYet />}</td><td className="dim">Borrowed on Osero&rsquo;s own credit line. <Link href="/foundry">Follow the money</Link></td></tr>
          <tr><td>Savings with the Osero code</td><td className="r">{c ? <Fig kind="estimated">{usd(c.totals.attributed)}</Fig> : <NotYet />}</td><td className="dim">sUSDS that entered with code 3000 and is still there. <Link href="/capital">See the history</Link></td></tr>
          <tr className="grp"><th colSpan={3}>Partner products that count for Drops</th></tr>
          <tr><td>Yearn USDS-1 vault</td><td className="r">{a ? <Fig>{usd(a.yearnUsds1)}</Fig> : <NotYet />}</td><td className="dim">Run by Yearn. Anyone can deposit, with or without Osero.</td></tr>
          <tr><td>Yield+ (goUSDC and goUSDT)</td><td className="r">{a ? <Fig kind="estimated">{usd(a.yieldPlusUsdc + a.yieldPlusUsdt)}</Fig> : <NotYet />}</td><td className="dim">Run by Gauntlet. Vault shares counted at $1 each, so slightly low.</td></tr>
          <tr><td>Flex Osero sUSDS yVault</td><td className="r">{a ? <Fig>{usd(a.flexSusds)}</Fig> : <NotYet />}</td><td className="dim">Run by Flex.</td></tr>
          <tr className="grp"><th colSpan={3}>Sky, the protocol underneath</th></tr>
          <tr><td>All sUSDS on Ethereum</td><td className="r">{a ? <Fig>{usd(a.susdsAssets)}</Fig> : <NotYet />}</td><td className="dim">Every saver in the Sky ecosystem, through any app.</td></tr>
          <tr><td>Sky Savings Rate</td><td className="r">{a ? <Fig>{pct(a.ssr)}</Fig> : <NotYet />}</td><td className="dim">Yearly rate, set by Sky governance. It can change.</td></tr>
        </tbody></table>
    </Section>

    <Section title="Worth knowing">
      <ul className="time">
        <li className={started ? undefined : 'next'}><h3>{date(RULES_1_1.effectiveFrom)}: Drops Terms 1.1 {started ? 'in force' : 'start'}</h3><p className="dim">goUSDT counts too, goUSDC counts back to 20 August 2026, and holders must accept the new terms to see their Drops. <Link href="/rules">Compare both versions</Link></p></li>
        <li><h3>Docs and chain: {drift.chainAsOf ? `${differs} differences` : 'comparison not available yet'}</h3><p className="dim">Limits, spells and venues in Osero&rsquo;s documentation, next to what the chain says today. <Link href="/drift">Open Drift Watch</Link></p></li>
        <li><h3>Your own wallet</h3><p className="dim">See which code your savings carry and an estimate of your Drops, from the address alone. <Link href="/check">Check a wallet</Link></p></li>
      </ul>
      <p className="links"><Csv name="foundry-now" label="Foundry funds (CSV)" /><Out href="https://www.osero.com">Official Osero site</Out></p>
    </Section>
  </>;
}
