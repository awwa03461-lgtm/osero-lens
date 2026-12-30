'use client';
import { useMemo, useState } from 'react';
import { TimeChart } from './chart';
import { FLOW_COLOR, NETWORK_COLOR } from '@/lib/colors';
import { NETWORKS, NETWORK_IDS } from '@/lib/registry';
import type { NetworkId } from '@/lib/drops/rules';
import type { CapitalSnapshot } from '@/lib/capital';
const RANGES = [['30', '30 days'], ['90', '90 days'], ['all', 'Since the first deposit']] as const;
export function CapitalCharts({ days, users }: Pick<CapitalSnapshot, 'days' | 'users'>) {
  const [range, setRange] = useState<'30' | '90' | 'all'>('all'), [net, setNet] = useState<NetworkId | 'all'>('all');
  const v = useMemo(() => {
    const first = users.findIndex((u) => u.everWallets > 0), all = users.slice(Math.max(0, first)), list = (range === 'all' ? all : all.slice(-Number(range))).map((u) => u.day);
    const map = new Map(days.map((d) => [`${d.day}:${d.network}`, d])), nets = net === 'all' ? NETWORK_IDS.filter((n) => days.some((d) => d.network === n)) : [net];
    const get = (d: string, n: NetworkId) => map.get(`${d}:${n}`), sum = (d: string, f: (r: CapitalSnapshot['days'][number]) => number) => nets.reduce((a, n) => { const r = get(d, n); return a + (r ? f(r) : 0); }, 0);
    let acc = 0; const before = new Set(list), cum = new Map<string, number>();
    for (const u of all) { acc += sum(u.day, (r) => r.deposits); if (before.has(u.day)) cum.set(u.day, acc); }
    return { list, nets, get, sum, cum, users: users.filter((u) => before.has(u.day)) };
  }, [days, users, range, net]);
  return <>
    <div className="card row"><div className="seg" role="group" aria-label="Period">{RANGES.map(([k, l]) => <button key={k} type="button" aria-pressed={range === k} onClick={() => setRange(k)}>{l}</button>)}</div>
      <div className="seg" role="group" aria-label="Network">{(['all', ...NETWORK_IDS] as const).map((k) => <button key={k} type="button" aria-pressed={net === k} onClick={() => setNet(k)}>{k === 'all' ? 'All networks' : NETWORKS[k].label}</button>)}</div></div>
    <div className="card"><TimeChart title="Attributed capital" note="Value when each UTC day closed." kind="area" unit="usd" days={v.list} series={v.nets.map((n) => ({ name: NETWORKS[n].label, color: NETWORK_COLOR[n], values: v.list.map((d) => v.get(d, n)?.attributed ?? 0) }))} csv="capital-daily" height={320} badge /></div>
    <div className="card"><TimeChart title="Money in and out per day" note="Below zero: withdrawn, sent away, or moved under another app's code." kind="columns" unit="usd" days={v.list} series={[{ name: 'Deposited', color: FLOW_COLOR.deposited, values: v.list.map((d) => v.sum(d, (r) => r.deposits + r.retaggedIn)) }, { name: 'Withdrawn', color: FLOW_COLOR.withdrawn, values: v.list.map((d) => -v.sum(d, (r) => r.withdrawn)) }, { name: 'Sent away', color: FLOW_COLOR.sent, values: v.list.map((d) => -v.sum(d, (r) => r.sent)) }, { name: 'Changed code', color: FLOW_COLOR.retagged, values: v.list.map((d) => -v.sum(d, (r) => r.retaggedOut)) }]} csv="capital-daily" /></div>
    <div className="grid"><div className="card c6"><TimeChart title="Cumulative deposits" note="Every deposit with the Osero code, never reduced by withdrawals. Not the current balance." kind="line" unit="usd" days={v.list} series={[{ name: 'Cumulative deposits', color: '#17A56B', values: v.list.map((d) => v.cum.get(d) ?? 0) }]} csv="capital-daily" height={260} fill badge /></div>
      <div className="card c6"><TimeChart title="Wallets" note={net === 'all' ? 'Across all networks. One address counts once.' : 'Always across all networks, so one address counts once.'} kind="line" unit="count" days={v.list} series={[{ name: 'Ever used the Osero code', color: '#6EA2FB', values: v.users.map((u) => u.everWallets) }, { name: '$100 or more now', color: '#17A56B', values: v.users.map((u) => u.activeWallets) }]} csv="wallets-daily" height={260} fill badge /></div></div>
  </>;
}
