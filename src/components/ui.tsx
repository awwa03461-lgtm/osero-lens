import type { ReactNode } from 'react';
import { time } from '@/lib/format';
export type Kind = 'onchain' | 'reported' | 'estimated';
const SAY: Record<Kind, string> = { onchain: 'on-chain', reported: 'reported', estimated: 'estimated' };
/** A number and, in its underline, where it comes from. */
export const Fig = ({ kind = 'onchain', children }: { kind?: Kind; children: ReactNode }) => <span className={`fig ${kind}`} title={SAY[kind][0]!.toUpperCase() + SAY[kind].slice(1)}>{children}<span className="vh"> ({SAY[kind]})</span></span>;
export const NotYet = () => <span className="not">not available yet</span>;
export const Section = ({ title, note, children, id }: { title: string; note?: ReactNode; children: ReactNode; id?: string }) => <section className="sec" id={id}><header><h2>{title}</h2>{note && <p>{note}</p>}</header><div>{children}</div></section>;
export const AsOf = ({ at, children }: { at: number; children?: ReactNode }) => <p className="asof"><span>Read {time(at)}</span>{children}</p>;
export const Csv = ({ name, label = 'Download CSV' }: { name: string; label?: string }) => <a href={`/api/csv/${name}.csv`} download>{label}</a>;
export const Out = ({ href, children }: { href: string; children: ReactNode }) => <a href={href} target="_blank" rel="noreferrer">{children}</a>;
