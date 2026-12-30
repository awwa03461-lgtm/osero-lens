import type { Metadata } from 'next';
import Link from 'next/link';
import { Csv, Fig, Hero, Kpi, NotYet, Out, Section, Updated } from '@/components/ui';
import { MoneyTrail } from '@/components/trail';
import { TimeChart } from '@/components/chart';
import { getDebtHistory, getFoundry, getMovements } from '@/server/data';
import { NETWORKS, SPELLS } from '@/lib/registry';
import { compact, date, full, pct, shortHex, usd } from '@/lib/format';
export const metadata: Metadata = { title: 'Foundry Money Trail', description: 'What Osero Foundry borrowed from Sky and where every dollar is now, read from Ethereum and Base.' };
export const revalidate = 600;
const DEST = [['base-vault', 'USDC Prime vault, Base', '#1557EA'], ['ethereum-vault', 'USDC Prime vault, Ethereum', '#E39A2D'], ['test-facility', 'Test NFAT Facility', '#17A56B'], ['test-proxy', 'Test facility proxy', '#8AD3B1'], ['sparklend', 'SparkLend USDS', '#9C6BE0']] as const;

export default async function Foundry() {
  const [r, history, moves] = await Promise.all([getFoundry(), getDebtHistory(), getMovements()]);
  const s = r.ok ? r.value : null, m = moves.ok ? moves.value : null, shares = s?.places.find((p) => p.id === 'base-vault');
  return <>
    <Hero title="Money Trail" lead="Osero Foundry borrows USDS from Sky and lends it on. Follow that money from the credit line to where it sits now, contract by contract.">{s && <Updated at={r.ok ? r.asOf : 0} />}</Hero>
    <dl className="kpis">
      <Kpi icon="bank" label="Borrowed from Sky" value={s && compact(s.debt)} unit="USDS" kind="onchain" />
      <Kpi icon="search" label="Found in contracts" value={s && usd(s.total)} kind="onchain" />
      <Kpi icon="layers" label="Largest place" value={shares && usd(shares.usd)} kind="onchain"><span>USDC Prime vault, Base</span></Kpi>
      <Kpi icon="bars" label="Ceiling today" value={s && compact(s.line)} unit="USDS" kind="onchain"><span>{s && `${pct(s.debt / s.line, 0)} used`}</span></Kpi>
    </dl>
    {s ? <>
      <Section title="Where it is now" note="The top bar is measured against today’s ceiling, the bars below it against the full debt. Vault positions are dollars paid out for the shares today, as the vault itself reports."><MoneyTrail state={s} /><p className="links"><Csv name="foundry-now" /><span>Ethereum block {full(s.block)}</span><span>Base block {full(s.baseBlock)}</span></p></Section>
      <Section title="Does it add up?" note="Money found, compared with money owed.">
        <table><tbody><tr><td>Found in all five places</td><td className="r"><Fig>${full(s.total)}</Fig></td></tr><tr><td>Owed to Sky</td><td className="r"><Fig>{full(s.debt)} USDS</Fig></td></tr><tr className="sum"><td>{s.difference >= 0 ? 'More found than owed' : 'Less found than owed'}</td><td className="r"><Fig kind="estimated">${full(Math.abs(s.difference))}</Fig></td></tr></tbody></table>
        <p>{s.difference >= 0 ? 'The places on this page hold more than the debt. The surplus can come from interest earned, minus fees not yet paid.' : 'The places on this page hold less than the debt. That alone does not prove a loss: money can be moving between networks, or sit in a contract not listed here yet.'} USDC and USDS are both taken at $1.</p>
        {shares?.shares && <p className="dim">One easy mistake: the Base vault position is {full(shares.shares)} shares, but a share is worth more than a dollar. Reading shares as dollars would hide ${full(shares.usd - shares.shares)}.</p>}
      </Section></> : <p className="err" style={{ marginTop: 28 }}>{!r.ok && r.reason}</p>}
    <Section title="The test facility" note="About ten million dollars that older explanations left out.">
      <p>In December 2026 Foundry sent money to the Test NFAT Facility and to its proxy. Both were approved in the <Out href={SPELLS[4].url}>3 December 2026 spell</Out>, whose code describes the proxy as Sky-owned.{s && s.difference >= 0 && ' Together with the vaults they explain the full debt, so this is not a shortfall.'}</p>
      <p className="dim">The terms of the test and its planned end are not public. <Link href="/drift">See if Osero&rsquo;s documentation lists it</Link></p>
    </Section>
    <Section title="History" note="From the transfers of both ALM Proxies since June 2026.">
      {m && m.days.length > 1 ? <TimeChart title="Net amount sent to each place" note="Money sent minus money returned. Interest is not included." kind="area" unit="usd" days={m.days.map((d) => d.day)} series={DEST.map(([k, name, color]) => ({ name, color, values: m.days.map((d) => Math.max(0, d[k])) }))} csv="foundry-transfers" /> : <p className="dim">Transfer history is <NotYet />. {!moves.ok && moves.reason}</p>}
      {history.length > 1 && <TimeChart title="Debt to Sky" kind="line" unit="usd" days={history.map((h) => h.day)} series={[{ name: 'Debt', color: '#1557EA', values: history.map((h) => h.debt) }]} height={220} csv="foundry-daily" fill badge />}
      {m && m.moves.length > 0 && <div className="scroll" tabIndex={0} role="region" aria-label="Latest transfers"><table><thead><tr><th>Day</th><th>Movement</th><th className="r">Amount</th><th>Transaction</th></tr></thead><tbody>{m.moves.slice(0, 20).map((x, i) => <tr key={x.tx + i}><td style={{ whiteSpace: 'nowrap' }}>{date(x.ts)}</td><td>{x.out ? 'To' : 'From'} {x.label}<span className="small">{NETWORKS[x.network].label}</span></td><td className="r">{full(x.usd)} {x.asset}</td><td><Out href={`${NETWORKS[x.network].explorer}/tx/${x.tx}`}><span className="mono">{shortHex(x.tx)}</span></Out></td></tr>)}</tbody></table></div>}
    </Section>
    <Section title="Limits" note="How much Foundry may borrow.">
      <dl className="facts"><div><dt>Ceiling today</dt><dd>{s ? <Fig>{full(s.line / 1e6, 1)}M</Fig> : <NotYet />}<span className="small">USDS, moves with use</span></dd></div><div><dt>Highest possible ceiling</dt><dd>{s ? <Fig>{full(s.maxLine / 1e6)}M</Fig> : <NotYet />}<span className="small">USDS, set by Sky</span></dd></div><div><dt>Room added per step</dt><dd>{s ? <Fig>{full(s.gap / 1e6)}M</Fig> : <NotYet />}<span className="small">{s ? `USDS, at most every ${full(s.ttlHours)} hours` : 'USDS'}</span></dd></div><div><dt>Cap for both vaults</dt><dd><Fig kind="reported">80M</Fig><span className="small">USDC, from Osero&rsquo;s docs</span></dd></div></dl>
    </Section>
    <Section title="Decisions" note="Osero spells: governance changes that switch things on.">
      <ol className="time">{SPELLS.map((x) => <li key={x.date}><h3>{date(x.date)}: {x.title}</h3><p className="dim">{x.text} <Out href={x.url}>Forum post</Out></p></li>)}</ol>
    </Section>
  </>;
}
