'use client';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { compact, date, dateShort, full, usd } from '@/lib/format';

export type Unit = 'usd' | 'count' | 'drops' | 'x';
export interface Series { name: string; color: string; values: number[] }
interface Props { title: string; note?: string; days: string[]; series: Series[]; kind: 'line' | 'area' | 'columns'; unit: Unit; height?: number; reference?: { name: string; value: number }; csv?: string; floor?: number; /** Soft fill under lines. */ fill?: boolean; /** Write the latest value of each line on the chart. */ badge?: boolean; head?: boolean }
const show = (u: Unit, v: number) => (u === 'usd' ? usd(v) : u === 'x' ? `${v.toFixed(2)}x` : u === 'drops' ? full(v) : full(v));
const trim = (s: string) => s.replace(/\.0+(?=[KMB]?$)/, '').replace(/(\.\d*?[1-9])0+(?=[KMB]?$)/, '$1');
const tick = (u: Unit, v: number) => (u === 'usd' ? trim(usd(v)) : u === 'x' ? `${v.toFixed(2)}x` : v >= 1e4 ? trim(compact(v)) : full(v));
function scale(lo: number, hi: number, n = 4): number[] {
  if (hi === lo) hi = lo + 1;
  const raw = (hi - lo) / n, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s >= raw)!;
  const out: number[] = []; for (let v = Math.floor(lo / step + 1e-9) * step; v < hi + step * 0.999; v += step) out.push(Math.abs(v) < step / 1e6 ? 0 : v);
  return out;
}
/** Lines, stacked areas or stacked columns over UTC days. Negative columns stack below zero. */
export function TimeChart({ title, note, days, series, kind, unit, height = 280, reference, csv, floor, fill, badge, head = true }: Props) {
  const box = useRef<HTMLDivElement>(null), [w, setW] = useState(720), [at, setAt] = useState<number | null>(null), [table, setTable] = useState(false), id = useId();
  useEffect(() => { const el = box.current; if (!el) return; const o = new ResizeObserver(([e]) => setW(Math.max(260, Math.round(e!.contentRect.width)))); o.observe(el); return () => o.disconnect(); }, []);
  const g = useMemo(() => {
    const n = days.length, stacked = kind !== 'line';
    const tops = days.map((_, i) => (stacked ? series.reduce((a, s) => a + Math.max(0, s.values[i]!), 0) : Math.max(...series.map((s) => s.values[i]!))));
    const lows = days.map((_, i) => (stacked ? series.reduce((a, s) => a + Math.min(0, s.values[i]!), 0) : Math.min(...series.map((s) => s.values[i]!))));
    const ticks = scale(floor ?? Math.min(0, ...lows), Math.max(...tops, reference?.value ?? -Infinity)), lo = ticks[0]!, hi = ticks[ticks.length - 1]!;
    const left = 12 + Math.max(...ticks.map((t) => tick(unit, t).length)) * 7.4, right = 10, top = badge ? 40 : 14, bottom = 28, pw = w - left - right, ph = height - top - bottom, slot = pw / Math.max(1, n);
    const x = (i: number) => left + (kind === 'columns' ? (i + 0.5) * slot : n === 1 ? pw / 2 : (i * pw) / (n - 1)), y = (v: number) => top + ((hi - v) / (hi - lo)) * ph;
    const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(pw / 84)))), xt = days.map((d, i) => [d, i] as const).filter(([, i]) => i % every === 0 && x(i) < w - 24);
    return { n, ticks, x, y, slot, left, right, top, bottom, xt, pw };
  }, [days, series, kind, w, height, unit, reference, floor, badge]);
  const pick = (e: PointerEvent<SVGSVGElement>) => { const r = e.currentTarget.getBoundingClientRect(), px = e.clientX - r.left - g.left; setAt(Math.max(0, Math.min(g.n - 1, kind === 'columns' ? Math.floor(px / g.slot) : Math.round((px / g.pw) * (g.n - 1))))); };
  const key = (e: KeyboardEvent) => { const m = ({ ArrowLeft: -1, ArrowRight: 1, Home: -1e9, End: 1e9 } as Record<string, number>)[e.key]; if (m) { e.preventDefault(); setAt((v) => Math.max(0, Math.min(g.n - 1, (v ?? (m > 0 ? -1 : g.n)) + m))); } else if (e.key === 'Escape') setAt(null); };
  if (!days.length) return null;
  const gid = (k: number) => `${id}g${k}`.replace(/:/g, '');
  const marks = () => {
    if (kind === 'line') return series.map((s, k) => { const d = s.values.map((v, i) => `${i ? 'L' : 'M'}${g.x(i).toFixed(1)} ${g.y(v).toFixed(1)}`).join(''), zero = g.y(g.ticks[0]!).toFixed(1);
      return <g key={s.name}>{fill && <path d={`${d}L${g.x(g.n - 1).toFixed(1)} ${zero}L${g.x(0).toFixed(1)} ${zero}Z`} fill={`url(#${gid(k)})`} />}<path d={d} fill="none" stroke={s.color} strokeWidth={2.4} strokeLinejoin="round" strokeLinecap="round" /></g>; });
    const up = new Array<number>(g.n).fill(0), dn = new Array<number>(g.n).fill(0);
    if (kind === 'area') return series.map((s) => {
      const base = [...up]; s.values.forEach((v, i) => { up[i]! += Math.max(0, v); });
      const topLine = up.map((v, i) => `${i ? 'L' : 'M'}${g.x(i).toFixed(1)} ${g.y(v).toFixed(1)}`).join(''), back = base.map((v, i) => `L${g.x(i).toFixed(1)} ${g.y(v).toFixed(1)}`).reverse().join('');
      return <g key={s.name}><path d={`${topLine}${back}Z`} fill={series.length > 1 ? s.color : `url(#${gid(0)})`} fillOpacity={series.length > 1 ? 0.88 : 1} />{series.length > 1 ? <path d={topLine} fill="none" stroke="#fff" strokeWidth={1.5} /> : <path d={topLine} fill="none" stroke={s.color} strokeWidth={2.4} strokeLinejoin="round" />}</g>;
    });
    const bw = Math.min(24, Math.max(1, g.slot - (g.slot > 5 ? 2 : g.slot * 0.2)));
    return series.map((s) => <path key={s.name} fill={s.color} d={s.values.map((v, i) => { if (!v) return ''; const acc = v > 0 ? up : dn, a = acc[i]!, b = (acc[i] = a + v), y0 = g.y(a), y1 = g.y(b), gap = a && Math.abs(y1 - y0) > 3 ? (v > 0 ? -1.5 : 1.5) : 0; return `M${(g.x(i) - bw / 2).toFixed(1)} ${(y0 + gap).toFixed(1)}h${bw.toFixed(1)}V${y1.toFixed(1)}h${(-bw).toFixed(1)}Z`; }).join('')} />);
  };
  const sum = kind !== 'line' && series.length > 1 && at !== null ? series.reduce((a, s) => a + s.values[at]!, 0) : null;
  return (
    <figure className="chart" ref={box} aria-labelledby={`${id}t`}>
      <figcaption><span><h3 id={`${id}t`} className={head ? undefined : 'vh'}>{title}</h3>{note && <span className="small dim">{note}</span>}</span><span className="links"><button className="txt" type="button" onClick={() => setTable(!table)} aria-expanded={table}>{table ? 'Show chart' : 'Show table'}</button>{csv && <a className="txt" href={`/api/csv/${csv}.csv`} download>Download CSV</a>}</span></figcaption>
      {series.length > 1 && <div className="legend">{series.map((s) => <span key={s.name}><i style={{ background: s.color }} />{s.name}</span>)}</div>}
      {table ? <div className="scroll" style={{ maxHeight: 360, overflowY: 'auto' }} tabIndex={0}><table><thead><tr><th>Day (UTC)</th>{series.map((s) => <th key={s.name} className="r">{s.name}</th>)}</tr></thead><tbody>{days.map((d, i) => [d, i] as const).reverse().map(([d, i]) => <tr key={d}><td>{date(d)}</td>{series.map((s) => <td key={s.name} className="r">{show(unit, s.values[i]!)}</td>)}</tr>)}</tbody></table></div> : (
        <svg className="plot" height={height} viewBox={`0 0 ${w} ${height}`} role="img" tabIndex={0} aria-label={`${title}. ${date(days[0]!)} to ${date(days[g.n - 1]!)}. Use the arrow keys to read values, or show the table.`} onPointerMove={pick} onPointerDown={pick} onPointerLeave={(e) => e.pointerType === 'mouse' && setAt(null)} onKeyDown={key} onBlur={() => setAt(null)}>
          <defs>{series.map((s, k) => <linearGradient key={s.name} id={gid(k)} x1="0" y1="0" x2="0" y2="1"><stop stopColor={s.color} stopOpacity={0.3} /><stop offset="1" stopColor={s.color} stopOpacity={0.03} /></linearGradient>)}</defs>
          {g.ticks.map((t) => <g key={t}><line x1={g.left} x2={w - g.right} y1={g.y(t)} y2={g.y(t)} stroke={t === 0 ? '#aab3c4' : '#ece7de'} /><text className="axis" x={g.left - 8} y={g.y(t) + 4} textAnchor="end">{tick(unit, t)}</text></g>)}
          {g.xt.map(([d, i]) => <text key={d} className="axis" x={g.x(i)} y={height - 8} textAnchor={i === 0 && kind !== 'columns' ? 'start' : 'middle'}>{dateShort(d)}</text>)}
          {at !== null && kind === 'columns' && <rect x={g.x(at) - g.slot / 2} width={g.slot} y={g.top} height={height - g.top - g.bottom} fill="#edf2fd" />}
          {marks()}
          {reference && <g><line x1={g.left} x2={w - g.right} y1={g.y(reference.value)} y2={g.y(reference.value)} stroke="#4a5570" strokeWidth={1.5} strokeDasharray="6 4" /><text className="axis" x={w - g.right} y={g.y(reference.value) + (g.y(reference.value) < g.top + 18 ? 16 : -6)} textAnchor="end">{reference.name} {show(unit, reference.value)}</text></g>}
          {badge && at === null && kind !== 'columns' && (() => {
            const own = kind === 'area' ? [{ color: series.length > 1 ? '#33446f' : series[0]!.color, v: series.reduce((a, s) => a + s.values[g.n - 1]!, 0) }] : series.map((s) => ({ color: s.color, v: s.values[g.n - 1]! }));
            let floorY = Infinity; const x = g.x(g.n - 1);
            return own.sort((a, b) => a.v - b.v).map((b, k) => { const text = tick(unit, b.v), bw = text.length * 8 + 18, py = g.y(b.v), below = k === 0 && own.length > 1 && py + 40 < height - g.bottom, y = below ? py + 11 : Math.max(2, Math.min(py - 35, floorY - 30)); floorY = below ? py + 22 : y; return <g key={k}><circle cx={x} cy={py} r={4.5} fill={b.color} stroke="#fff" strokeWidth={2} /><rect x={w - g.right + 4 - bw} y={y} width={bw} height={26} rx={7} fill={`color-mix(in srgb, ${b.color} 78%, #0d1a3a)`} /><text className="badge" x={w - g.right + 4 - bw / 2} y={y + 18} textAnchor="middle">{text}</text></g>; });
          })()}
          {at !== null && kind !== 'columns' && <g><line x1={g.x(at)} x2={g.x(at)} y1={g.top} y2={height - g.bottom} stroke="#4a5570" strokeOpacity={0.6} />{kind === 'line' && series.map((s) => <circle key={s.name} cx={g.x(at)} cy={g.y(s.values[at]!)} r={4.5} fill={s.color} stroke="#fff" strokeWidth={2} />)}</g>}
        </svg>)}
      {at !== null && !table && <div className="tip" role="status" style={g.x(at) > w / 2 ? { right: w - g.x(at) + 12, bottom: height - 60 } : { left: g.x(at) + 12, bottom: height - 60 }}><b>{date(days[at]!)}</b>{series.filter((s) => s.values[at] || series.length < 4).map((s) => <div key={s.name}><i style={{ background: s.color }} />{s.name}<b>{show(unit, s.values[at]!)}</b></div>)}{sum !== null && <div>Total<b>{show(unit, sum)}</b></div>}</div>}
    </figure>
  );
}
