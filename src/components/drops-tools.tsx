'use client';
import { useMemo, useState } from 'react';
import { TimeChart } from './chart';
import { Fig } from './ui';
import { computeDrops, DAY, fromDay, summarizeNow, toDay, type DropsEvent, type PositionKey } from '@/lib/drops/engine';
import { RULES_1_1, type NetworkId, type PlaceId } from '@/lib/drops/rules';
import { NETWORKS, NETWORK_IDS } from '@/lib/registry';
import { makeLeverage, makeValuer, type MarketData } from '@/lib/valuation';
import { date, full, usd } from '@/lib/format';

export interface Step { id: number; act: 'add' | 'withdraw'; usd: number; day: string; key: PositionKey }
export const PLACE_KEYS: PositionKey[] = [...NETWORK_IDS.map((n): PositionKey => `savings:${n}`), 'gousdc:ethereum', 'gousdt:ethereum', 'yearn-usds1:ethereum', 'flex-susds:ethereum', 'flex-borrow:ethereum'];
export const keyLabel = (k: PositionKey) => { const [p, n] = k.split(':') as [PlaceId, NetworkId]; return p === 'savings' ? `Savings, ${NETWORKS[n].label}` : RULES_1_1.places[p].label; };

/** Turns plain dollar steps into engine events. A deposit through Osero also sets the tag. */
export function stepsToEvents(steps: Step[], market: MarketData): DropsEvent[] {
  const value = makeValuer(market), out: DropsEvent[] = [];
  for (const s of [...steps].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.id - b.id))) {
    const t = fromDay(s.day), v = value(s.key, t, t), units = s.usd / (Number.isFinite(v) && v > 0 ? v : 1);
    if (s.act === 'add') out.push({ t, key: s.key, kind: 'in', units }, { t, key: s.key, kind: 'tag' }); else out.push({ t, key: s.key, kind: 'out', units });
  }
  return out;
}
const safeValue = (market: MarketData) => { const v = makeValuer(market); return (k: PositionKey, at: number, o: number) => { const x = v(k, at, o); return Number.isFinite(x) ? x : 1; }; };

export function Planner({ events, market, now, leverage }: { events: DropsEvent[]; market: MarketData; now: number; leverage?: number }) {
  const today = toDay(now), tomorrow = toDay(now + DAY), [months, setMonths] = useState(6), [steps, setSteps] = useState<Step[]>([]);
  const [draft, setDraft] = useState<{ act: Step['act']; usd: string; day: string; key: PositionKey }>({ act: 'add', usd: '1000', day: tomorrow, key: (events.find((e) => e.kind === 'in')?.key ?? 'savings:ethereum') as PositionKey }), [error, setError] = useState('');
  const until = Math.floor(now / DAY) * DAY + Math.round(months * 30.4) * DAY, last = toDay(until - DAY);
  const v = useMemo(() => {
    const known = makeLeverage(market), opts = { until, usdPerUnit: safeValue(market), leverage: (_: PlaceId, d: string) => leverage ?? known.at(d) ?? 1 }, start = Math.floor(now / DAY) * DAY;
    const base = computeDrops(events, opts), plan = steps.length ? computeDrops([...events, ...stepsToEvents(steps, market)].sort((a, b) => a.t - b.t), opts) : base, days: string[] = [];
    for (let t = start; t < until; t += DAY) days.push(toDay(t));
    const curve = (r: typeof base) => { const m = new Map(r.days.map((d) => [d.day, d.drops])); let acc = r.days.filter((d) => d.day < days[0]!).reduce((a, d) => a + d.drops, 0); return days.map((d) => { acc += (m.get(d) ?? 0) + (d === RULES_1_1.effectiveFrom ? r.yieldPlusCredit : 0); return Math.round(acc); }); };
    const daily = (r: typeof base) => r.days.at(-1)?.day === days.at(-1) ? r.days.at(-1)! : null;
    return { base, plan, days, b: curve(base), p: curve(plan), bd: daily(base), pd: daily(plan), max: summarizeNow(plan, until, opts).maxTenureDay };
  }, [events, market, now, until, steps, leverage]);
  const add = () => {
    const n = Number(draft.usd.replace(/[, $]/g, ''));
    if (!(n > 0) || n > 1e10) return setError('Enter an amount above zero.');
    if (!/^\d{4}-\d\d-\d\d$/.test(draft.day) || draft.day <= today || draft.day > last) return setError(`Choose a day from ${date(tomorrow)} to ${date(last)}.`);
    setError(''); setSteps([...steps, { id: Date.now(), act: draft.act, usd: n, day: draft.day, key: draft.key }]);
  };
  const quick = (n: number) => { setError(''); setSteps([...steps, { id: Date.now(), act: 'add', usd: n, day: tomorrow, key: draft.key }]); };
  const diff = v.p.at(-1)! - v.b.at(-1)!;
  return <>
    <div className="row" style={{ alignItems: 'center' }}><div className="seg" role="group" aria-label="Look ahead">{[1, 3, 6, 12].map((m) => <button key={m} type="button" aria-pressed={months === m} onClick={() => setMonths(m)}>{m === 1 ? '1 month' : `${m} months`}</button>)}</div>
      <div className="row"><span className="small dim">Try tomorrow:</span>{[1000, 5000].map((n) => <button key={n} type="button" className="btn quiet" onClick={() => quick(n)}>+${full(n)}</button>)}{steps.length > 0 && <button type="button" className="txt" onClick={() => setSteps([])}>Clear steps</button>}</div></div>
    {Math.max(...v.p, ...v.b) >= 1 ? <TimeChart title={`Total Drops until ${date(last)}`} note={`If nothing else changes. The savings rate${leverage === undefined ? ' and Yield+ leverage stay' : ' stays'} at the latest value.${v.base.yieldPlusCredit > 0 && now < fromDay(RULES_1_1.effectiveFrom) ? ' The step on 12 January is the one-off Yield+ credit.' : ''}`} kind="line" unit="drops" days={v.days} series={steps.length ? [{ name: 'With your steps', color: '#17A56B', values: v.p }, { name: 'Without them', color: '#1557EA', values: v.b }] : [{ name: 'Estimated Drops', color: '#1557EA', values: v.p }]} fill badge height={290} /> : <p className="dim">Nothing to draw: no Drops are collected until {date(last)}. Add a deposit of $100 or more below to see its effect.</p>}
    <dl className="facts" aria-live="polite"><div><dt>Estimated total by then</dt><dd><Fig kind="estimated">{full(v.p.at(-1) ?? 0)}</Fig>{steps.length > 0 && <span className="small">{diff >= 0 ? '+' : '−'}{full(Math.abs(diff))} from your steps</span>}</dd></div><div><dt>Drops on the last day</dt><dd><Fig kind="estimated">{full(v.pd?.drops ?? 0)}</Fig><span className="small">{v.pd ? `${usd(v.pd.countedUsd)} counted` : 'Nothing counted that day'}</span></dd></div><div><dt>Tenure on the last day</dt><dd><Fig kind="estimated">{v.pd && v.pd.base > 0 ? `${(v.pd.drops / v.pd.base).toFixed(2)}x` : '1.00x'}</Fig><span className="small">{v.max ? `All money at 2.00x on ${date(v.max)}` : 'Tenure is not growing'}</span></dd></div></dl>
    {v.pd && !v.pd.eligible && <p className="err">{steps.length ? 'With these steps the counted balance is under $100' : 'The counted balance is under $100'}, so days collect nothing and tenure pauses.</p>}
    <h3>Add your own step</h3>
    <form className="form" onSubmit={(e) => { e.preventDefault(); add(); }}>
      <label className="field">Step<select value={draft.act} onChange={(e) => setDraft({ ...draft, act: e.target.value as Step['act'] })}><option value="add">Add money</option><option value="withdraw">Withdraw</option></select></label>
      <label className="field">Amount in dollars<input inputMode="decimal" value={draft.usd} onChange={(e) => setDraft({ ...draft, usd: e.target.value })} /></label>
      <label className="field">On day<input type="date" min={tomorrow} max={last} value={draft.day} onChange={(e) => setDraft({ ...draft, day: e.target.value })} /></label>
      <label className="field">Place<select value={draft.key} onChange={(e) => setDraft({ ...draft, key: e.target.value as PositionKey })}>{PLACE_KEYS.map((k) => <option key={k} value={k}>{keyLabel(k)}</option>)}</select></label>
      <button className="btn" type="submit">Add step</button>
    </form>
    {error && <p className="err" role="alert">{error}</p>}
    {steps.length > 0 && <table><tbody>{[...steps].sort((a, b) => (a.day < b.day ? -1 : 1)).map((s) => <tr key={s.id}><td>{date(s.day)}</td><td>{s.act === 'add' ? 'Add' : 'Withdraw'} {usd(s.usd)}<span className="small">{keyLabel(s.key)}</span></td><td className="r"><button className="txt" type="button" onClick={() => setSteps(steps.filter((x) => x.id !== s.id))}>Remove<span className="vh"> step on {date(s.day)}</span></button></td></tr>)}</tbody></table>}
  </>;
}
