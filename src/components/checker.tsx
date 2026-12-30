'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { TimeChart } from './chart';
import { Fig, Out, Section, AsOf } from './ui';
import { Planner, keyLabel } from './drops-tools';
import { NETWORK_COLOR, PLACE_COLOR } from '@/lib/colors';
import { DAY, toDay, type PositionKey } from '@/lib/drops/engine';
import { RULES_1_1, type NetworkId, type PlaceId } from '@/lib/drops/rules';
import { NETWORKS, OSERO_CODE } from '@/lib/registry';
import { codeLabel, estimateDrops, type HistoryRow, type WalletReport } from '@/lib/wallet';
import { date, full, shortHex, time, usd } from '@/lib/format';

const VALID = /^0x[0-9a-fA-F]{40}$/;
const ACT: Record<HistoryRow['kind'], string> = { 'osero-deposit': 'Deposit with the Osero code', 'other-deposit': 'Deposit', received: 'Received', withdrawn: 'Withdrawn', sent: 'Sent' };
export function Checker() {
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
    <form className="ask" onSubmit={(e) => { e.preventDefault(); void check(text); }} noValidate>
      <label className="field">Wallet address<input className="mono" value={text} onChange={(e) => setText(e.target.value)} placeholder="0x…" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} aria-invalid={!!error} aria-describedby={error ? 'check-error' : undefined} /></label>
      <button className="btn" disabled={busy}>{busy ? 'Checking…' : 'Check wallet'}</button>
    </form>
    {error && <p className="err" id="check-error" role="alert" style={{ marginTop: 16 }}>{error}</p>}
    <p className="small dim" role="status" style={{ marginTop: 12 }}>{busy ? 'Reading five networks. This can take up to a minute.' : 'You only need the public address. No connection, no signature.'}</p>
    {report && <div ref={out} tabIndex={-1} aria-busy={busy} style={{ outline: 'none' }}><Report r={report} again={() => check(report.address)} /></div>}
  </>;
}

function Report({ r, again }: { r: WalletReport; again: () => void }) {
  const [by, setBy] = useState<'network' | 'product'>('network'), [all, setAll] = useState(false);
  const partial = r.networks.filter((n) => !n.complete), start = Math.floor(r.asOf / DAY) * DAY;
  const e = useMemo(() => estimateDrops(r.events, r.market, r.asOf), [r]), { result, now } = e;
  const v = useMemo(() => {
    const group = (k: PositionKey) => (by === 'network' ? k.split(':')[1]! : k.split(':')[0]!), keys = [...new Set((Object.keys(result.byKey) as PositionKey[]).map(group))];
    const days: string[] = []; if (result.days.length) for (let t = Date.parse(`${result.days[0]!.day}T00:00:00Z`) / 1000; t < start; t += DAY) days.push(toDay(t));
    const map = new Map(result.days.map((d) => [d.day, d]));
    return { days, series: keys.map((g) => ({ name: by === 'network' ? NETWORKS[g as NetworkId].label : RULES_1_1.places[g as PlaceId].label, color: by === 'network' ? NETWORK_COLOR[g as NetworkId] : PLACE_COLOR[g as PlaceId], values: days.map((d) => Object.entries(map.get(d)?.byKey ?? {}).reduce((a, [k, x]) => a + (group(k as PositionKey) === g ? x! : 0), 0)) })), tenure: days.map((d) => { const x = map.get(d); return x && x.base > 0 && x.eligible ? x.drops / x.base : 1; }) };
  }, [result, by, start]);
  const last = result.days.at(-1), range = e.high - e.low > 1, held = r.networks.filter((n) => n.susdsUsd >= 0.01 || n.code !== null || !n.complete), untagged = r.networks.filter((n) => n.susdsUsd >= 1 && n.code !== OSERO_CODE);
  const breakdown = Object.entries(result.byKey).sort((a, b) => b[1]! - a[1]!) as [PositionKey, number][];
  return <>
    <div style={{ marginTop: 44 }}>
      {partial.length > 0 && <div className="err" style={{ marginBottom: 24 }}><p><strong>This result is partial.</strong> {partial.map((n) => `${NETWORKS[n.id].label}: ${n.problem ?? 'not read'}`).join(' ')} Totals below leave out what is missing.</p><p><button className="txt" onClick={again}>Check again</button></p></div>}
      {result.total > 0 ? <p className="state">This wallet has collected about <Fig kind="estimated">{full(result.total)} Drops</Fig> since 29 June 2026{now.dropsPerDay > 0 ? <>, and now adds <Fig kind="estimated">{full(now.dropsPerDay)}</Fig> a day at <Fig kind="estimated">{now.blendedTenure.toFixed(2)}x</Fig> tenure.</> : '. It collects nothing at the moment.'}</p>
        : <p className="state">{r.history.length ? 'This wallet has not collected Drops in this estimate.' : partial.length ? 'No activity was found on the networks that could be read.' : 'No Osero savings or partner vaults were found for this address.'}</p>}
      <AsOf at={r.asOf}><span>Estimated by Osero Lens, not official</span></AsOf>
      {range && <p style={{ marginTop: 14 }}>The honest range is <Fig kind="estimated">{full(e.low)} to {full(e.high)}</Fig>. {e.reasons.includes('leverage') && 'Yield+ leverage is unknown for some days. '}{e.reasons.includes('code-zero') && 'A deposit without a code may have removed the Osero tag.'}</p>}
    </div>
    <Section title="Tag Check" note="Savings count for Drops only while the latest code on that network is Osero’s, 3000.">
      {held.length ? <table className="stack"><thead><tr><th>Network</th><th>Latest code</th><th className="r">sUSDS value</th><th>Counts now</th></tr></thead><tbody>{held.map((n) => <tr key={n.id}><td>{NETWORKS[n.id].label}</td><td data-l="Latest code">{n.complete ? <>{codeLabel(n.code)}{n.code !== null && <span className="small">{n.code}{n.codeSince && `, since ${date(n.codeSince)}`}</span>}</> : 'Not fully read'}</td><td className="r" data-l="sUSDS value">{n.complete ? <Fig>{usd(n.susdsUsd)}</Fig> : 'Unknown'}</td><td data-l="Counts now">{!n.complete ? 'Unknown' : n.susdsUsd < 0.01 ? 'Nothing held' : n.code !== OSERO_CODE ? <span className="st differs">No, different or no code</span> : now.eligible ? <span className="st agrees">Yes</span> : <span className="st">Tagged, but under $100 in total</span>}</td></tr>)}</tbody></table> : <p>No sUSDS on any of the five networks.</p>}
      {untagged.length > 0 && <p className="note">{untagged.map((n) => `${usd(n.susdsUsd)} on ${NETWORKS[n.id].label}`).join(' and ')}: not counted, because the latest code there is not Osero’s. The terms say it counts again after funds are added through Osero on that network.</p>}
    </Section>
    {result.total > 0 && <>
      <Section title="Drops so far" note={last ? `Finished UTC days until ${date(last.day)}. Rules 1.0 apply until 11 January 2027, then 1.1.` : undefined}>
        <div className="seg" role="group" aria-label="Split by">{(['network', 'product'] as const).map((k) => <button key={k} type="button" aria-pressed={by === k} onClick={() => setBy(k)}>By {k}</button>)}</div>
        <TimeChart title="Estimated Drops per day" kind="columns" unit="drops" days={v.days} series={v.series} />
        <TimeChart title="Tenure" note="Average over all deposits, weighted by the Drops they collect." kind="line" unit="x" floor={1} days={v.days} series={[{ name: 'Tenure', color: '#141813', values: v.tenure }]} reference={{ name: 'Maximum', value: 2 }} height={200} />
        <p>{now.maxTenureDay ? <>Every deposit reaches 2.00x on <Fig kind="estimated">{date(now.maxTenureDay)}</Fig> if the balance stays and no day falls under $100.</> : 'Tenure is not growing now, because no counted balance of $100 or more is held.'}</p>
        <table><thead><tr><th>Place</th><th className="r">Estimated Drops</th></tr></thead><tbody>{breakdown.map(([k, x]) => <tr key={k}><td>{keyLabel(k)}</td><td className="r">{full(x)}</td></tr>)}<tr className="sum"><td>Total</td><td className="r">{full(result.total)}</td></tr></tbody></table>
        {result.yieldPlusCredit > 0 && <p className="dim">Includes {full(result.yieldPlusCredit)} Drops from the one-off Yield+ credit of 12 January 2027.</p>}
      </Section>
    </>}
    {r.events.length > 0 && <Section title="Look ahead" note="Test a deposit or a withdrawal on top of this wallet. Nothing happens on the chain."><Planner events={r.events.filter((x) => !(x.kind === 'untag' && x.code === 0))} market={r.market} now={r.asOf} heading="Add or withdraw" /></Section>}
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
