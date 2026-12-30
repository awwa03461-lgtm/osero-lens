import type { ReactNode } from 'react';
import { time } from '@/lib/format';
import { Icon, type IconName } from './icons';
export type Kind = 'onchain' | 'reported' | 'estimated';
const SAY: Record<Kind, string> = { onchain: 'on-chain', reported: 'reported', estimated: 'estimated' };
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
/** A number and, in its underline, where it comes from. */
export const Fig = ({ kind = 'onchain', children }: { kind?: Kind; children: ReactNode }) => <span className={`fig ${kind}`} title={cap(SAY[kind])}>{children}<span className="vh"> ({SAY[kind]})</span></span>;
export const KindTag = ({ kind }: { kind: Kind }) => <span className={`pill ${kind === 'onchain' ? 'g' : kind === 'reported' ? 'a' : 'b'}`}>{cap(SAY[kind])}</span>;
export const NotYet = () => <span className="not">not available yet</span>;
export const Section = ({ title, note, children, id, className = '', action }: { title: string; note?: ReactNode; children: ReactNode; id?: string; className?: string; action?: ReactNode }) => <section className={`card sec ${className}`} id={id}><header><div><h2>{title}</h2>{note && <p>{note}</p>}</div>{action}</header><div>{children}</div></section>;
export const Hero = ({ title, lead, children }: { title: string; lead: ReactNode; children?: ReactNode }) => <div className="hero"><div><h1>{title}</h1><p className="lead">{lead}</p></div>{children && <div className="stamp">{children}</div>}</div>;
export const Updated = ({ at }: { at: number }) => <span className="t"><Icon n="clock" />Last update: {time(at)}</span>;
export const AsOf = ({ at, children }: { at: number; children?: ReactNode }) => <p className="asof"><span>Read {time(at)}</span>{children}</p>;
export const Csv = ({ name, label = 'Download CSV' }: { name: string; label?: string }) => <a href={`/api/csv/${name}.csv`} download>{label}</a>;
export const Out = ({ href, children }: { href: string; children: ReactNode }) => <a href={href} target="_blank" rel="noreferrer">{children}</a>;
/** One headline number. The tag says where it comes from. */
export const Kpi = ({ icon, label, value, unit, kind, children, large }: { icon: IconName; label: ReactNode; value: ReactNode | null | undefined; unit?: string; kind?: Kind; children?: ReactNode; large?: boolean }) => <div className={`card kpi${large ? ' lg' : ''}`}><dt><span className="ic"><Icon n={icon} /></span><span>{label}</span></dt><dd>{value ?? <NotYet />}{value != null && unit && <small> {unit}</small>}</dd><dd className="sub" style={{ letterSpacing: 0, fontWeight: 400, fontSize: 14, fontFamily: 'inherit' }}>{children}{value != null && kind && <KindTag kind={kind} />}</dd></div>;
export const Change = ({ now, before, days = 7 }: { now: number; before: number | undefined; days?: number }) => {
  if (!before) return null; const p = now / before - 1, t = `${Math.abs(p * 100).toFixed(1)}%`;
  return Math.abs(p) < 0.0005 ? <span>No change ({days}d)</span> : <span><span className={p > 0 ? 'up' : 'down'}><span aria-hidden="true">{p > 0 ? '▲' : '▼'} </span>{p > 0 ? '+' : '−'}{t}</span> ({days}d)</span>;
};
export interface Slice { name: string; color: string; value: number; text: string }
/** Shares of one whole. Every value is also written next to it. */
export function Donut({ slices, center, sub, column }: { slices: Slice[]; center: string; sub: string; column?: boolean }) {
  const total = slices.reduce((a, s) => a + s.value, 0) || 1, R = 80, C = 2 * Math.PI * R, live = slices.filter((s) => s.value > 0); let at = 0;
  const share = (v: number) => { const p = (v / total) * 100; return v > 0 && p < 0.1 ? '<0.1%' : p > 99.9 && p < 100 ? '>99.9%' : `${p.toFixed(1)}%`; };
  return <div className={`donut${column ? ' col' : ''}`}><svg viewBox="0 0 208 208" role="img" aria-label={live.map((s) => `${s.name} ${share(s.value)}`).join(', ')}><g transform="rotate(-90 104 104)">{live.map((s) => { const len = (s.value / total) * C, gap = live.length > 1 && len > 6 ? 2 : 0, from = at; at += len; return <circle key={s.name} cx="104" cy="104" r={R} fill="none" stroke={s.color} strokeWidth="34" strokeDasharray={`${Math.max(0.8, len - gap)} ${C}`} strokeDashoffset={-from} />; })}</g><text className="n" style={center.length > 7 ? { fontSize: 20 } : undefined} x="104" y="105" textAnchor="middle">{center}</text><text className="s" x="104" y="126" textAnchor="middle">{sub}</text></svg>
    <ul className="dl">{slices.map((s) => <li key={s.name}><i style={{ background: s.color }} /><span>{s.name}</span><b>{s.text}</b><span className="p">{share(s.value)}</span></li>)}</ul></div>;
}
