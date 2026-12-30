import type { Metadata } from 'next';
import Link from 'next/link';
import { AsOf, Csv, Fig, NotYet, Section } from '@/components/ui';
import { CapitalCharts } from '@/components/capital-view';
import { CoverageTable, Gates } from '@/components/gates';
import { getCapital, getStatus } from '@/server/data';
import { ACTIVE_USD, MIN_GROUP } from '@/lib/capital';
import { NETWORKS } from '@/lib/registry';
import { full, pct, usd } from '@/lib/format';
export const metadata: Metadata = { title: 'Capital', description: 'Savings that came in with the Osero code: current value, cumulative deposits, wallets, flows, networks and retention.' };
export const revalidate = 600;
const month = (m: string) => new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${m}-01T00:00:00Z`));

export default async function Capital() {
  const [r, st] = await Promise.all([getCapital(), getStatus()]), c = r.ok ? r.value : null, t = c?.totals;
  const E = ({ v }: { v: string | null | undefined }) => (v ? <Fig kind="estimated">{v}</Fig> : <span style={{ fontSize: 17, letterSpacing: 0 }}><NotYet /></span>);
  return <>
    <h1>Capital</h1>
    <p className="lead">How much savings came in with the Osero code, how much is still there, and how long people stay. Four different numbers, kept apart.</p>
    {c && <AsOf at={r.ok ? r.asOf : 0}><Link href="/method">How this is counted</Link></AsOf>}
    <Section title="Four numbers" note="They answer different questions. Do not add them.">
      <dl className="facts">
        <div><dt>Attributed capital</dt><dd><E v={t && usd(t.attributed)} /><span className="small">Entered with the code and still there</span></dd></div>
        <div><dt>Tagged balance</dt><dd><E v={t && usd(t.tagged)} /><span className="small">Everything those wallets hold as sUSDS, however it arrived</span></dd></div>
        <div><dt>Cumulative deposits</dt><dd><E v={t && usd(t.cumulativeDeposits)} /><span className="small">{t ? `Of which ${usd(t.movedDeposits)} was moved, not new` : 'All deposits ever, before withdrawals'}</span></dd></div>
        <div><dt>Wallets with ${ACTIVE_USD} or more</dt><dd><E v={t && full(t.walletsActive)} /><span className="small">{t ? `${full(t.walletsEver)} ever, ${full(t.contractsEver)} of them smart contracts` : 'An address is not always one person'}</span></dd></div>
      </dl>
    </Section>
    {!c && <Section title="Why nothing is shown" note="Numbers appear only when every check has passed.">
      <p>{!r.ok && r.reason}</p>
      {st.ok ? <><Gates gates={st.value.gates} />{st.value.coverage.length > 0 && <CoverageTable rows={st.value.coverage} />}</> : <p className="dim">{st.reason}</p>}
      <p className="dim">When it opens, this page shows attributed capital by network, daily money in and out, cumulative deposits, wallets, retention, position sizes and referral codes, each with a CSV file.</p>
    </Section>}
    {c && <>
      <Section title="Over time" note="The filters apply to every chart in this section."><CapitalCharts days={c.days} users={c.users} /></Section>
      <Section title="By network"><table><thead><tr><th>Network</th><th className="r">Attributed</th><th className="r">Deposited</th><th className="r">Wallets</th></tr></thead><tbody>{c.networks.map((n) => <tr key={n.network}><td>{NETWORKS[n.network].label}</td><td className="r">{usd(n.attributed)}</td><td className="r">{usd(n.cumulativeDeposits)}</td><td className="r">{full(n.walletsActive)}</td></tr>)}</tbody></table><p className="small dim">Wallets are those with ${ACTIVE_USD} or more on that network. One address can appear on several networks, so this column does not add up to the total.</p></Section>
      <Section title="Who stays" note={`Wallets that held $${ACTIVE_USD} or more at the end of their first day, by month of first deposit.`}><div className="scroll" tabIndex={0} role="region" aria-label="Retention"><table><thead><tr><th>First deposit</th><th className="r">Wallets</th>{['30', '60', '90', '180'].map((k) => <th key={k} className="r">After {k} days</th>)}</tr></thead><tbody>{c.cohorts.map((x) => <tr key={x.month}><td>{month(x.month)}</td><td className="r">{full(x.wallets)}</td>{(['30', '60', '90', '180'] as const).map((k) => { const v = x.kept[k], p = v ? v.stayed / v.eligible : 0; if (v && v.eligible < MIN_GROUP) return <td key={k} className="r dim">Fewer than {MIN_GROUP}</td>; return <td key={k} className="r" style={v ? { background: `rgba(90,138,60,${(0.08 + p * 0.34).toFixed(2)})`, paddingRight: 12 } : undefined}>{v ? <>{pct(p, 0)}<span className="small">{v.stayed} of {v.eligible}</span></> : <span className="dim">Too early</span>}</td>; })}</tr>)}</tbody></table></div><p className="links"><Csv name="retention" /></p></Section>
      <Section title="Position sizes" note={`Groups of fewer than ${MIN_GROUP} wallets are not broken out.`}><table><thead><tr><th>Size now</th><th className="r">Wallets</th><th className="r">Capital</th></tr></thead><tbody>{c.sizes.map((s) => <tr key={s.label}><td>{s.label}</td><td className="r">{s.wallets === null ? `Fewer than ${MIN_GROUP}` : full(s.wallets)}</td><td className="r">{s.capital === null ? 'Not shown' : usd(s.capital)}</td></tr>)}</tbody></table>{t!.top10Share !== null && <p>The ten largest positions hold {pct(t!.top10Share, 0)} of attributed capital.</p>}</Section>
      <Section title="By referral code" note="Codes 3000 to 3999 are the range Osero’s SDK accepts. Only 3000 is counted as Osero here."><table className="stack"><thead><tr><th>Code</th><th>Holder</th><th className="r">Deposited</th><th className="r">Deposits</th><th className="r">Wallets</th></tr></thead><tbody>{c.codes.map((x) => <tr key={x.code}><td>{x.code}</td><td data-l="Holder">{x.label}</td><td className="r" data-l="Deposited">{usd(x.deposits)}</td><td className="r" data-l="Deposits">{full(x.count)}</td><td className="r" data-l="Wallets">{full(x.wallets)}</td></tr>)}</tbody></table><p className="links"><Csv name="codes" /></p></Section>
      <Section title="Checks passed">{<Gates gates={c.gates} />}</Section>
    </>}
  </>;
}
