import Link from 'next/link';
import { Change, Csv, Donut, Fig, Hero, Kpi, NotYet, Out, Section, Updated } from '@/components/ui';
import { Icon, type IconName } from '@/components/icons';
import { FundsBar } from '@/components/trail';
import { TimeChart } from '@/components/chart';
import { getCapital, getDrift, getFoundry, getSurroundings } from '@/server/data';
import { compact, date, dateShort, full, pct, usd } from '@/lib/format';
import { NETWORK_COLOR } from '@/lib/colors';
import { NETWORKS, NETWORK_IDS } from '@/lib/registry';
import { RULES_1_1 } from '@/lib/drops/rules';
import type { CapitalSnapshot } from '@/lib/capital';
export const revalidate = 600;
const TILES: [string, string, string, IconName, string][] = [['/check', 'Tag Check', 'Check a wallet’s Osero code, balance, history and estimated Drops.', 'wallet', 'g'], ['/drops', 'Drops Lab', 'Calculate Drops, tenure and projections for any amount.', 'bars', 'b'], ['/foundry', 'Money Trail', 'Follow Foundry funds from Sky to on-chain contracts.', 'layers', 'a'], ['/capital', 'Capital', 'Deposits, withdrawals, networks and who stays.', 'pie', 'v']];
const FLOWS = [['deposits', 'Deposited', 'g', 1], ['withdrawn', 'Withdrawn', 'r', -1], ['sent', 'Sent away', 'v', -1], ['retaggedOut', 'Changed code', 'a', -1]] as const;
/** The latest movements as one line per day, network and kind. No wallet is shown. */
const recent = (days: CapitalSnapshot['days']) => days.flatMap((d) => FLOWS.filter(([k]) => d[k] >= 1).map(([k, name, tone, sign]) => ({ day: d.day, network: d.network, name, tone, value: sign * d[k] }))).sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : Math.abs(b.value) - Math.abs(a.value))).slice(0, 6);

export default async function Overview() {
  const [foundry, capital, around, drift] = await Promise.all([getFoundry(), getCapital(), getSurroundings(), getDrift()]);
  const f = foundry.ok ? foundry.value : null, c = capital.ok ? capital.value : null, a = around.ok ? around.value : null, t = c?.totals;
  const started = new Date().toISOString().slice(0, 10) >= RULES_1_1.effectiveFrom, differs = drift.rows.filter((r) => r.status === 'differs').length;
  const users = c ? c.users.slice(Math.max(0, c.users.findIndex((u) => u.everWallets > 0))) : [], sums = new Map<string, number>();
  for (const d of c?.days ?? []) sums.set(d.day, (sums.get(d.day) ?? 0) + d.attributed);
  const list = users.map((u) => u.day), week = users.at(-8);
  return <>
    <Hero title="Osero Lens" lead="On-chain transparency for Osero: capital, Drops and Foundry activity."><Link className={`pill dot ${c ? 'g' : 'a'}`} href="/method">{c ? 'Data checked' : 'Data checks running'}</Link>{f && <Updated at={foundry.ok ? foundry.asOf : 0} />}</Hero>
    <dl className="kpis">
      <Kpi icon="layers" label="Foundry borrowed" value={f && compact(f.debt)} unit="USDS" kind="onchain"><span>from Sky</span></Kpi>
      <Kpi icon="wallet" label="Osero capital" value={t && usd(t.attributed)} kind="estimated">{t && <Change now={t.attributed} before={week && sums.get(week.day)} />}</Kpi>
      <Kpi icon="people" label="Wallets with $100 or more" value={t && full(t.walletsActive)} kind="estimated">{t && <Change now={t.walletsActive} before={week?.activeWallets} />}</Kpi>
      <Kpi icon="inflow" label="Deposited since April" value={t && usd(t.cumulativeDeposits)} kind="estimated">{t && <span>{usd(t.movedDeposits)} of it moved, not new</span>}</Kpi>
    </dl>
    {c ? <div className="grid">
      <Section className="c8" title="Osero capital over time" note="Savings that entered with code 3000 and are still there, at the end of each UTC day." action={<Link className="pill b" href="/capital">All charts</Link>}><TimeChart head={false} title="Osero capital over time" kind="area" unit="usd" days={list} series={[{ name: 'Osero capital', color: '#1557EA', values: list.map((d) => sums.get(d) ?? 0) }]} csv="capital-daily" height={352} badge /></Section>
      <Section className="c4" title="Capital by network"><Donut column center={usd(t!.attributed)} sub="Osero capital" slices={NETWORK_IDS.map((id) => { const v = c.networks.find((n) => n.network === id)?.attributed ?? 0; return { name: NETWORKS[id].label, color: NETWORK_COLOR[id], value: v, text: usd(v) }; })} /></Section>
    </div> : <Section title="Osero capital"><p>Capital brought in by the Osero code is <NotYet />. {!capital.ok && capital.reason} It appears after every publishing check passes. <Link href="/capital">See the checks</Link></p></Section>}
    <div className="grid">
      {c && <Section className="c7" title="Recent capital activity" note="Totals per UTC day and network. No wallet is shown." action={<Link className="pill b" href="/capital">View all</Link>}>
        <table className="mid"><thead><tr><th>Day</th><th>Type</th><th>Network</th><th className="r">Amount</th></tr></thead><tbody>{recent(c.days).map((x) => <tr key={`${x.day}${x.network}${x.name}`}><td style={{ whiteSpace: 'nowrap' }}>{dateShort(x.day)}</td><td><span className={`pill ${x.tone}`}>{x.name}</span></td><td><span className="net"><i style={{ background: NETWORK_COLOR[x.network] }} />{NETWORKS[x.network].label}</span></td><td className="r"><b className={x.value > 0 ? 'up' : undefined}>{x.value > 0 ? '+' : ''}{usd(x.value)}</b></td></tr>)}</tbody></table></Section>}
      <Section className={c ? 'c5' : 'c12'} title="Program snapshot"><ul className="snap">
        <li><Icon n="calendar" /><div><h3>Drops Terms 1.1</h3><p>{started ? 'In force since' : 'Start on'} {date(RULES_1_1.effectiveFrom)}. Yield+ counts back to 20 Aug 2026. <Link href="/rules">Compare versions</Link></p></div><span className="pill g">{started ? 'v1.1' : 'v1.0 now'}</span></li>
        <li><Icon n="sprout" /><div><h3>Yield+ by Gauntlet</h3><p>{a ? `${usd(a.yieldPlusUsdc + a.yieldPlusUsdt)} in both vaults, estimated. ` : ''}In the Gauntlet App since 29 Dec 2026.</p></div><span className="pill b">Code 3009</span></li>
        <li><Icon n="bank" /><div><h3>Foundry</h3><p>{f ? `${compact(f.debt)} USDS borrowed. ${f.difference >= 0 ? 'The money found covers it.' : 'Less was found than is owed.'}` : 'Not available yet.'} <Link href="/foundry">Follow it</Link></p></div>{f && <span className={`pill ${f.difference >= 0 ? 'g' : 'a'}`}>{f.difference >= 0 ? 'Tracked' : 'Check'}</span>}</li>
        <li><Icon n="wave" /><div><h3>Docs and chain</h3><p>Osero&rsquo;s documentation next to the chain. <Link href="/drift">Open Drift Watch</Link></p></div>{drift.chainAsOf && <span className={`pill ${differs ? 'a' : 'g'}`}>{differs ? `${differs} differ` : 'All agree'}</span>}</li>
      </ul></Section>
    </div>
    <ul className="tiles">{TILES.map(([href, name, text, icon, tone]) => <li key={href}><Link href={href} className={`tile ${tone}`}><span className="ic"><Icon n={icon} /></span><strong>{name}</strong><p>{text}</p><span className="go"><Icon n="arrow" /></span></Link></li>)}</ul>
    <div style={{ marginTop: 18 }}>
      <Section title="Where the Foundry money is" action={<Link className="pill b" href="/foundry">Money Trail</Link>}>{f ? <FundsBar state={f} /> : <p>Foundry funds are <NotYet />. {!foundry.ok && foundry.reason}</p>}</Section>
      <Section title="Three layers, never added up" note="Osero, its partners and Sky each run their own products. A Sky-wide total is not Osero’s total.">
        <table className="stack"><thead><tr><th>What</th><th className="r">Now</th><th>What it means</th></tr></thead>
          <tbody>
            <tr className="grp"><th colSpan={3}>Osero</th></tr>
            <tr><td>Foundry debt to Sky</td><td className="r">{f ? <Fig>{full(f.debt)} USDS</Fig> : <NotYet />}</td><td className="dim">Borrowed on Osero&rsquo;s own credit line.</td></tr>
            <tr><td>Savings with the Osero code</td><td className="r">{t ? <Fig kind="estimated">{usd(t.attributed)}</Fig> : <NotYet />}</td><td className="dim">sUSDS that entered with code 3000 and is still there.</td></tr>
            <tr className="grp"><th colSpan={3}>Partner products that count for Drops</th></tr>
            <tr><td>Yearn USDS-1 vault</td><td className="r">{a ? <Fig>{usd(a.yearnUsds1)}</Fig> : <NotYet />}</td><td className="dim">Run by Yearn. Anyone can deposit, with or without Osero.</td></tr>
            <tr><td>Yield+ (goUSDC and goUSDT)</td><td className="r">{a ? <Fig kind="estimated">{usd(a.yieldPlusUsdc + a.yieldPlusUsdt)}</Fig> : <NotYet />}</td><td className="dim">Run by Gauntlet. Vault shares counted at $1 each, so slightly low.</td></tr>
            <tr><td>Flex Osero sUSDS yVault</td><td className="r">{a ? <Fig>{usd(a.flexSusds)}</Fig> : <NotYet />}</td><td className="dim">Run by Flex.</td></tr>
            <tr className="grp"><th colSpan={3}>Sky, the protocol underneath</th></tr>
            <tr><td>All sUSDS on Ethereum</td><td className="r">{a ? <Fig>{usd(a.susdsAssets)}</Fig> : <NotYet />}</td><td className="dim">Every saver in the Sky ecosystem, through any app.</td></tr>
            <tr><td>Sky Savings Rate</td><td className="r">{a ? <Fig>{pct(a.ssr)}</Fig> : <NotYet />}</td><td className="dim">Yearly rate, set by Sky governance. It can change.</td></tr>
          </tbody></table>
        <p className="links"><Csv name="foundry-now" label="Foundry funds (CSV)" /><Out href="https://www.osero.com">Official Osero site</Out></p>
      </Section>
    </div>
  </>;
}
