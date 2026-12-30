import type { Metadata } from 'next';
import Link from 'next/link';
import { Change, Csv, Donut, Hero, Kpi, Section, Updated } from '@/components/ui';
import { CapitalCharts } from '@/components/capital-view';
import { CoverageTable, Gates } from '@/components/gates';
import { getCapital, getStatus } from '@/server/data';
import { ACTIVE_USD, MIN_GROUP } from '@/lib/capital';
import { NETWORKS } from '@/lib/registry';
import { NETWORK_COLOR } from '@/lib/colors';
import { full, pct, usd } from '@/lib/format';
export const metadata: Metadata = { title: 'Capital', description: 'Savings that came in with the Osero code: current value, cumulative deposits, wallets, flows, networks and retention.' };
export const revalidate = 600;
const month = (m: string) => new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${m}-01T00:00:00Z`));

export default async function Capital() {
  const [r, st] = await Promise.all([getCapital(), getStatus()]), c = r.ok ? r.value : null, t = c?.totals;
  const week = c?.users.at(-8), before = week && c!.days.filter((d) => d.day === week.day), sum = (k: 'attributed' | 'tagged') => before?.reduce((x, d) => x + d[k], 0);
  return <>
    <Hero title="Capital" lead="How much savings came in with the Osero code, how much is still there, and how long people stay. Four different numbers, never added together.">{c && <Updated at={r.ok ? r.asOf : 0} />}<Link className={`pill dot ${c ? 'g' : 'a'}`} href="/method">{c ? 'Data checked' : 'Data checks running'}</Link></Hero>
    <dl className="kpis">
      <Kpi icon="wallet" label="Attributed capital" value={t && usd(t.attributed)} kind="estimated">{t && <Change now={t.attributed} before={sum('attributed')} />}<span>Entered with the code and still there</span></Kpi>
      <Kpi icon="layers" label="Tagged balance" value={t && usd(t.tagged)} kind="estimated"><span>All sUSDS those wallets hold, however it arrived</span></Kpi>
      <Kpi icon="inflow" label="Cumulative deposits" value={t && usd(t.cumulativeDeposits)} kind="estimated"><span>{t ? `${usd(t.movedDeposits)} of it was moved, not new` : 'All deposits ever, before withdrawals'}</span></Kpi>
      <Kpi icon="people" label={`Wallets with $${ACTIVE_USD} or more`} value={t && full(t.walletsActive)} kind="estimated"><span>{t ? `${full(t.walletsEver)} ever, ${full(t.contractsEver)} of them smart contracts` : 'An address is not always one person'}</span></Kpi>
    </dl>
    {!c && <Section title="Why nothing is shown" note="Numbers appear only when every check has passed.">
      <p>{!r.ok && r.reason}</p>
      {st.ok ? <><Gates gates={st.value.gates} />{st.value.coverage.length > 0 && <CoverageTable rows={st.value.coverage} />}</> : <p className="dim">{st.reason}</p>}
      <p className="dim">When it opens, this page shows attributed capital by network, daily money in and out, cumulative deposits, wallets, retention, position sizes and referral codes, each with a CSV file.</p>
    </Section>}
    {c && <>
      <CapitalCharts days={c.days} users={c.users} />
      <div className="grid"><Section className="c5" title="Share by network"><Donut column center={usd(t!.attributed)} sub="Attributed" slices={c.networks.map((n) => ({ name: NETWORKS[n.network].label, color: NETWORK_COLOR[n.network], value: n.attributed, text: usd(n.attributed) }))} /></Section>
      <Section className="c7" title="By network"><table><thead><tr><th>Network</th><th className="r">Attributed</th><th className="r">Deposited</th><th className="r">Wallets</th></tr></thead><tbody>{c.networks.map((n) => <tr key={n.network}><td>{NETWORKS[n.network].label}</td><td className="r">{usd(n.attributed)}</td><td className="r">{usd(n.cumulativeDeposits)}</td><td className="r">{full(n.walletsActive)}</td></tr>)}</tbody></table><p className="small dim">Wallets are those with ${ACTIVE_USD} or more on that network. One address can appear on several networks, so this column does not add up to the total.</p></Section></div>
      <Section title="Who stays" note={`Wallets that held $${ACTIVE_USD} or more at the end of their first day, by month of first deposit.`}><div className="scroll" tabIndex={0} role="region" aria-label="Retention"><table><thead><tr><th>First deposit</th><th className="r">Wallets</th>{['30', '60', '90', '180'].map((k) => <th key={k} className="r">After {k} days</th>)}</tr></thead><tbody>{c.cohorts.map((x) => <tr key={x.month}><td>{month(x.month)}</td><td className="r">{full(x.wallets)}</td>{(['30', '60', '90', '180'] as const).map((k) => { const v = x.kept[k], p = v ? v.stayed / v.eligible : 0; if (v && v.eligible < MIN_GROUP) return <td key={k} className="r dim">Fewer than {MIN_GROUP}</td>; return <td key={k} className="r" style={v ? { background: `rgba(21,87,234,${(0.05 + p * 0.23).toFixed(2)})`, paddingRight: 12 } : undefined}>{v ? <>{pct(p, 0)}<span className="small">{v.stayed} of {v.eligible}</span></> : <span className="dim">Too early</span>}</td>; })}</tr>)}</tbody></table></div><p className="links"><Csv name="retention" /></p></Section>
      <div className="grid"><Section className="c5" title="Position sizes" note={`Groups of fewer than ${MIN_GROUP} wallets are not broken out.`}><table><thead><tr><th>Size now</th><th className="r">Wallets</th><th className="r">Capital</th></tr></thead><tbody>{c.sizes.map((s) => <tr key={s.label}><td>{s.label}</td><td className="r">{s.wallets === null ? `Fewer than ${MIN_GROUP}` : full(s.wallets)}</td><td className="r">{s.capital === null ? 'Not shown' : usd(s.capital)}</td></tr>)}</tbody></table>{t!.top10Share !== null && <p>The ten largest positions hold {pct(t!.top10Share, 0)} of attributed capital.</p>}</Section>
      <Section className="c7" title="By referral code" note="Codes 3000 to 3999 are the range Osero’s SDK accepts. Only 3000 is counted as Osero here."><table className="stack"><thead><tr><th>Code</th><th>Holder</th><th className="r">Deposited</th><th className="r">Deposits</th><th className="r">Wallets</th></tr></thead><tbody>{c.codes.map((x) => <tr key={x.code}><td>{x.code}</td><td data-l="Holder">{x.label}</td><td className="r" data-l="Deposited">{usd(x.deposits)}</td><td className="r" data-l="Deposits">{full(x.count)}</td><td className="r" data-l="Wallets">{full(x.wallets)}</td></tr>)}</tbody></table><p className="links"><Csv name="codes" /></p></Section></div>
      <Section title="Checks passed"><Gates gates={c.gates} /></Section>
    </>}
  </>;
}
