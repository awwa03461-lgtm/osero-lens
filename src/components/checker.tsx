'use client';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { TimeChart } from './chart';
import { Change, Donut, Fig, Kpi, Out, Section } from './ui';
import { Icon } from './icons';
import { HowCounted } from './how';
import { Planner, keyLabel } from './drops-tools';
import { NETWORK_COLOR, PLACE_COLOR } from '@/lib/colors';
import { DAY, toDay, type PositionKey } from '@/lib/drops/engine';
import { RULES_1_1, type NetworkId, type PlaceId } from '@/lib/drops/rules';
import { NETWORKS, OSERO_CODE } from '@/lib/registry';
import { makeValuer } from '@/lib/valuation';
import { codeLabel, estimateDrops, type HistoryRow, type WalletReport } from '@/lib/wallet';
import { date, full, shortHex, time, usd } from '@/lib/format';

const VALID = /^0x[0-9a-fA-F]{40}$/;
const ACT: Record<HistoryRow['kind'], string> = { 'osero-deposit': 'Deposit with the Osero code', 'other-deposit': 'Deposit', received: 'Received', withdrawn: 'Withdrawn', sent: 'Sent' };
export function Checker({ children }: { children: ReactNode }) {
  const [text, setText] = useState(''), [report, setReport] = useState<WalletReport | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), seq = useRef(0), out = useRef<HTMLDivElement>(null);
  const check = async (raw: string) => {
    const address = raw.trim();
    if (!VALID.test(address)) { setError('Enter a full wallet address: 0x followed by 40 characters.'); return; }
    const mine = ++seq.current; setBusy(true); setError('');
    try {
      const r = await fetch('/api/check', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ address }) }), body = await r.json().catch(() => null);
      if (mine !== seq.current) return;
      if (!r.ok || !body) { setReport(null); setError(body?.error ?? 'The check did not finish. Check again in a minute.'); return; }
      setReport(body); history.replaceState(null, '', `#${address}`); requestAnimationFrame(() => out.current?.focus({ preventScroll: true }));
    } catch { if (mine === seq.current) setError('No connection to Osero Lens. Check your internet and try again.'); } finally { if (mine === seq.current) setBusy(false); }
  };
  useEffect(() => {
    // An address in the link is checked on arrival, and again when the link changes on an open page.
    const read = () => { const h = location.hash.slice(1); if (VALID.test(h)) { setText(h); void check(h); } };
    read(); window.addEventListener('hashchange', read); return () => window.removeEventListener('hashchange', read);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <>
    <div className="hero"><div>{children}</div>
      <form className="ask" onSubmit={(e) => { e.preventDefault(); void check(text); }} noValidate>
        <div className="box"><Icon n="search" /><input className="mono" aria-label="Wallet address" value={text} onChange={(e) => setText(e.target.value)} placeholder="0x…" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} aria-invalid={!!error} aria-describedby={error ? 'check-error' : undefined} />{text && <button type="button" className="icon" aria-label="Clear address" onClick={() => { setText(''); setError(''); }}><Icon n="close" /></button>}</div>
        <button className="btn" disabled={busy}><Icon n="search" />{busy ? 'Checking…' : 'Check wallet'}</button>
        <p className="small dim hint" role="status">{busy ? 'Reading five networks. This can take up to a minute.' : 'You only need the public address. No connection, no signature.'}</p>
        {error && <p className="err hint" id="check-error" role="alert">{error}</p>}
      </form></div>
    {report && <div ref={out} tabIndex={-1} aria-busy={busy} style={{ outline: 'none', marginBottom: 18 }}><Report r={report} again={() => check(report.address)} /></div>}
    <HowCounted />
  </>;
}

function Report({ r, again }: { r: WalletReport; again: () => void }) {
  const [copied, setCopied] = useState(false), [by, setBy] = useState<'network' | 'product'>('network'), [all, setAll] = useState(false);
  const partial = r.networks.filter((n) => !n.complete), start = Math.floor(r.asOf / DAY) * DAY;
  const e = useMemo(() => estimateDrops(r.events, r.market, r.asOf), [r]), { result, now } = e;
  const v = useMemo(() => {
    const group = (k: PositionKey) => (by === 'network' ? k.split(':')[1]! : k.split(':')[0]!), keys = [...new Set((Object.keys(result.byKey) as PositionKey[]).map(group))];
    const days: string[] = []; if (result.days.length) for (let t = Date.parse(`${result.days[0]!.day}T00:00:00Z`) / 1000; t < start; t += DAY) days.push(toDay(t));
    const map = new Map(result.days.map((d) => [d.day, d]));
    return { days, series: keys.map((g) => ({ name: by === 'network' ? NETWORKS[g as NetworkId].label : RULES_1_1.places[g as PlaceId].label, color: by === 'network' ? NETWORK_COLOR[g as NetworkId] : PLACE_COLOR[g as PlaceId], values: days.map((d) => Object.entries(map.get(d)?.byKey ?? {}).reduce((a, [k, x]) => a + (group(k as PositionKey) === g ? x! : 0), 0)) })), tenure: days.map((d) => { const x = map.get(d); return x && x.base > 0 && x.eligible ? x.drops / x.base : 1; }) };
  }, [result, by, start]);
  const last = result.days.at(-1), range = e.high - e.low > 1, held = r.networks.filter((n) => n.susdsUsd >= 0.01 || n.code !== null || !n.complete), untagged = r.networks.filter((n) => n.susdsUsd >= 1 && n.code !== OSERO_CODE);
  const breakdown = Object.entries(result.byKey).filter(([, x]) => x! > 0).sort((a, b) => b[1]! - a[1]!) as [PositionKey, number][];
  const counted = result.days.filter((d) => d.eligible), tagged = r.networks.filter((n) => n.code === OSERO_CODE).length, byDay = new Map(result.days.map((d) => [d.day, d.drops])), week = Array.from({ length: 7 }, (_, i) => byDay.get(toDay(start - (7 - i) * DAY)) ?? 0), peak = Math.max(...week, 1), before7 = byDay.get(toDay(start - 8 * DAY)) ?? 0;
  const tranches = useMemo(() => { const value = makeValuer(r.market), out: { key: PositionKey; usd: number; days: number; since: number }[] = []; for (const p of result.positions) if (p.tagged) for (const t of p.tranches) { const x = t.units * value(p.key, r.asOf, t.openedAt); if (x >= 1) out.push({ key: p.key, usd: x, days: t.eligibleDays, since: t.openedAt }); } return out.sort((a, b) => b.usd - a.usd); }, [r, result]);
  const active = r.events.length > 0 || r.history.length > 0, max = RULES_1_1.eligibleDaysToMax, blendedDays = Math.round((now.blendedTenure - 1) * max);
  const verdict: [string, string, 'check' | 'info'] = partial.length ? ['a', 'Only partly read', 'info'] : now.eligible && now.dropsPerDay > 0 ? ['g', 'Collecting Drops', 'check'] : held.length || active ? ['a', 'Not collecting Drops now', 'info'] : ['', 'No Osero savings found', 'info'];
  const colorOf = (k: PositionKey) => (k.startsWith('savings:') ? NETWORK_COLOR[k.split(':')[1] as NetworkId] : { gousdc: '#2BA8C4', gousdt: '#B8902B', 'yearn-usds1': '#D4547A', 'flex-susds': '#6B5BD2', 'flex-borrow': '#69738C', savings: '#1557EA' }[k.split(':')[0] as PlaceId]);
  return <>
    <section className="card status state" aria-label="Result">
      <div className="who"><span className="ic"><Icon n="wallet" /></span><div><span className="small dim">Wallet</span><br /><strong className="mono" title={r.address}>{shortHex(r.address)}</strong> <button type="button" className="icon" aria-label={copied ? 'Address copied' : 'Copy address'} onClick={() => { navigator.clipboard?.writeText(r.address).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1600); }, () => {}); }}><Icon n={copied ? 'check' : 'copy'} /></button><a className="icon" href={`https://etherscan.io/address/${r.address}`} target="_blank" rel="noreferrer" aria-label="Open in Etherscan"><Icon n="out" /></a></div></div>
      <div><span className={`pill ${verdict[0]}`}><Icon n={verdict[2]} />{verdict[1]}</span><p className="small dim" style={{ marginTop: 5 }}>{tagged ? `Osero code 3000 on ${tagged} ${tagged === 1 ? 'network' : 'networks'}` : held.length ? 'No network carries the Osero code' : 'Five networks read'}</p></div>
      <div className="end"><span>Read {time(r.asOf)}</span><button type="button" className="icon" onClick={again} aria-label="Check again"><Icon n="refresh" /></button></div>
    </section>
    {partial.length > 0 && <div className="err" style={{ marginBottom: 18 }}><p><strong>This result is partial.</strong> {partial.map((n) => `${NETWORKS[n.id].label}: ${n.problem ?? 'not read'}`).join(' ')} Totals below leave out what is missing.</p><p><button className="txt" onClick={again}>Check again</button></p></div>}
    {result.total > 0 && <dl className="kpis">
      <Kpi large icon="drop" label="Estimated Drops" value={full(result.total)} kind="estimated"><span>not official</span></Kpi>
      <Kpi large icon="calendar" label="Drops per day now" value={full(now.dropsPerDay)}>{before7 > 0 && week[6]! > 0 && <Change now={week[6]!} before={before7} />}<span className="spark" style={{ flexBasis: '100%' }} role="img" aria-label={`Last seven finished days: ${week.map((x) => full(x)).join(', ')}`}>{week.map((x, i) => <i key={i} style={{ height: `${(x / peak) * 100}%` }} />)}</span></Kpi>
      <Kpi large icon="layers" label="Tenure multiplier" value={`${now.blendedTenure.toFixed(2)}×`}><span className="meter" style={{ flexBasis: '100%', marginTop: 4 }}><div style={{ width: `${Math.max(2, (now.blendedTenure - 1) * 100)}%` }} /></span><span>{now.dropsPerDay > 0 ? `${blendedDays} of ${max} days, blended` : 'Nothing is counting now'}</span></Kpi>
      <Kpi large icon="clock" label="Days counted" value={full(counted.length)}><span>{counted[0] && `First one: ${date(counted[0].day)}`}</span></Kpi>
    </dl>}
    {range && <p className="note" style={{ marginBottom: 18 }}>The honest range is <Fig kind="estimated">{full(e.low)} to {full(e.high)}</Fig>. {e.reasons.includes('leverage') && 'Yield+ leverage is unknown for some days. '}{e.reasons.includes('code-zero') && 'A deposit without a code may have removed the Osero tag.'}</p>}
    {result.total <= 0 && <section className="card" style={{ marginBottom: 18 }}><p style={{ fontSize: 18 }}>{r.history.length ? 'This wallet has not collected Drops in this estimate.' : partial.length ? 'No activity was found on the networks that could be read.' : 'No Osero savings or partner vaults were found for this address.'}</p></section>}
    {r.events.length > 0 && <div className="grid">
      <Section className={result.total > 0 ? 'c8' : 'c12'} title="Drops projection" note="Test a deposit or a withdrawal on top of this wallet. Nothing happens on the chain."><Planner events={r.events.filter((x) => !(x.kind === 'untag' && x.code === 0))} market={r.market} now={r.asOf} /></Section>
      {result.total > 0 && <div className="c4 stackcol">
        <Section title="Drops by network and product"><Donut column center={full(result.total)} sub="Drops" slices={breakdown.map(([k, x]) => ({ name: keyLabel(k), color: colorOf(k), value: x, text: full(x) }))} />{result.yieldPlusCredit > 0 && <p className="small dim">Includes {full(result.yieldPlusCredit)} Drops from the one-off Yield+ credit of 12 January 2027.</p>}</Section>
        {tranches.length > 0 && <Section title="Tenure of each deposit" note="Every deposit has its own clock."><ul style={{ listStyle: 'none', padding: 0 }}>{tranches.slice(0, 5).map((t, i) => { const x = Math.min(2, 1 + t.days / max); return <li key={i} style={{ marginTop: i ? 14 : 0 }}><div className="row tight"><span>{usd(t.usd)} <span className="small dim">{keyLabel(t.key)}</span></span><strong>{x.toFixed(2)}×</strong></div><div className="meter slim"><div style={{ width: `${Math.max(1.5, (x - 1) * 100)}%` }} /></div></li>; })}</ul>{tranches.length > 5 && <p className="small dim">The five largest of {tranches.length}.</p>}<p className="small dim">{now.maxTenureDay ? `All reach 2.00× on ${date(now.maxTenureDay)} if the balance stays and no day falls under $100.` : 'Tenure is not growing now, because no counted balance of $100 or more is held.'}</p></Section>}
      </div>}
    </div>}
    <Section title="Code on each network" note="Savings count for Drops only while the latest code on that network is Osero’s, 3000.">
      {held.length ? <table className="stack"><thead><tr><th>Network</th><th>Latest code</th><th className="r">sUSDS value</th><th>Counts now</th></tr></thead><tbody>{held.map((n) => <tr key={n.id}><td>{NETWORKS[n.id].label}</td><td data-l="Latest code">{n.complete ? <>{codeLabel(n.code)}{n.code !== null && <span className="small">{n.code}{n.codeSince && `, since ${date(n.codeSince)}`}</span>}</> : 'Not fully read'}</td><td className="r" data-l="sUSDS value">{n.complete ? <Fig>{usd(n.susdsUsd)}</Fig> : 'Unknown'}</td><td data-l="Counts now">{!n.complete ? 'Unknown' : n.susdsUsd < 0.01 ? 'Nothing held' : n.code !== OSERO_CODE ? <span className="st differs">No, different or no code</span> : now.eligible ? <span className="st agrees">Yes</span> : <span className="st">Tagged, but under $100 in total</span>}</td></tr>)}</tbody></table> : <p>No sUSDS on any of the five networks.</p>}
      {untagged.length > 0 && <p className="note">{untagged.map((n) => `${usd(n.susdsUsd)} on ${NETWORKS[n.id].label}`).join(' and ')}: not counted, because the latest code there is not Osero’s. The terms say it counts again after funds are added through Osero on that network.</p>}
    </Section>
    {result.total > 0 && <Section title="Drops so far" note={last ? `Finished UTC days until ${date(last.day)}. Rules 1.0 apply until 11 January 2027, then 1.1.` : undefined}>
        <div className="seg" role="group" aria-label="Split by">{(['network', 'product'] as const).map((k) => <button key={k} type="button" aria-pressed={by === k} onClick={() => setBy(k)}>By {k}</button>)}</div>
        <TimeChart title="Estimated Drops per day" kind="columns" unit="drops" days={v.days} series={v.series} />
        <TimeChart title="Tenure" note="Average over all deposits, weighted by the Drops they collect." kind="line" unit="x" floor={1} days={v.days} series={[{ name: 'Tenure', color: '#17A56B', values: v.tenure }]} reference={{ name: 'Maximum', value: 2 }} height={220} fill />
    </Section>}
    {r.history.length > 0 && <Section title="Deposits and withdrawals" note={`${full(r.history.length)} movements, newest first. Dollar value on the day.`}>
      <table className="stack"><thead><tr><th>Day</th><th>Movement</th><th className="r">Value</th><th>Transaction</th></tr></thead><tbody>{(all ? r.history : r.history.slice(0, 12)).map((h, i) => <tr key={`${h.tx}${i}`}><td style={{ whiteSpace: 'nowrap' }} title={time(h.ts)}>{date(h.ts)}</td><td>{ACT[h.kind]}{h.code !== undefined && h.code !== OSERO_CODE && ` with code ${h.code}`}<span className="small">{keyLabel(`${h.place}:${h.network}`)}</span></td><td className="r">{usd(h.usd)}</td><td><Out href={`${NETWORKS[h.network].explorer}/tx/${h.tx}`}><span className="mono">{shortHex(h.tx)}</span></Out></td></tr>)}</tbody></table>
      {r.history.length > 12 && <button className="btn quiet" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${full(r.history.length)}`}</button>}
    </Section>}
    <Section title="What this cannot see"><ul>
      <li>Whether the wallet has accepted Osero&rsquo;s terms or is excluded by them.</li><li>Private partner agreements, campaign awards and corrections made by Osero.</li>
      {r.flexBorrowPossible && <li><strong>Yearn shares left this wallet.</strong> If they went to Flex Borrow as collateral, the real figure is higher.</li>}
      {r.unpriced.length > 0 && <li><strong>{r.unpriced.map((p) => RULES_1_1.places[p].label).join(' and ')}</strong> could not be valued yet and {r.unpriced.length === 1 ? 'is' : 'are'} left out.</li>}
    </ul></Section>
  </>;
}
