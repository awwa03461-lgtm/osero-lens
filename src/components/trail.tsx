import { Fig, Out } from './ui';
import type { FoundryState } from '@/lib/foundry';
import { NETWORKS } from '@/lib/registry';
import { full, shortHex, usd } from '@/lib/format';
export const PLACE_TONE: Record<FoundryState['places'][number]['id'], string> = { 'base-vault': '#1557EA', 'test-facility': '#17A56B', 'test-proxy': '#8AD3B1', 'ethereum-vault': '#E39A2D', idle: '#9AA3B5' };
const name = (p: FoundryState['places'][number]) => (p.id.endsWith('vault') ? `${p.label}, ${p.network}` : p.label);
/** One bar, split by where the money is. */
export function FundsBar({ state }: { state: FoundryState }) {
  const shown = [...state.places].sort((a, b) => b.usd - a.usd).filter((p) => p.usd / state.total > 0.002), rest = state.places.filter((p) => !shown.includes(p)).reduce((a, p) => a + p.usd, 0);
  return <figure className="chart">
    <div className="split" role="img" aria-label={shown.map((p) => `${name(p)} ${usd(p.usd)}`).join(', ')}>{shown.map((p) => <div key={p.id} style={{ flex: `${p.usd} 0 0`, background: PLACE_TONE[p.id] }} title={`${name(p)}: ${usd(p.usd)}`} />)}</div>
    <div className="legend" style={{ marginTop: 12 }}>{shown.map((p) => <span key={p.id}><i style={{ background: PLACE_TONE[p.id] }} />{name(p)} <b style={{ color: 'var(--ink)', fontWeight: 640 }}>{usd(p.usd)}</b></span>)}{rest > 0 && <span>Elsewhere {usd(rest)}</span>}</div></figure>;
}
/** The credit line as a trunk, each destination as a branch drawn to the same scale. */
export function MoneyTrail({ state: s }: { state: FoundryState }) {
  const w = (v: number, of: number) => `${Math.max(0.4, (v / of) * 100)}%`;
  return <ul className="trail"><li className="src">
    <div className="row"><strong>Sky credit line</strong><span><Fig>{full(s.debt)} USDS</Fig> borrowed</span></div>
    <div className="track" title={`Current ceiling ${full(s.line)} USDS`}><div className="bar" style={{ width: w(s.debt, s.line), background: 'linear-gradient(90deg,#1557ea,#25b98a)' }} /></div>
    <div className="row small dim"><span>Credit line {`ALLOCATOR-PRYSM-A`}</span><span>Ceiling today {full(s.line)} USDS</span></div></li>
    <li><ul className="fork">{[...s.places].sort((a, b) => b.usd - a.usd).map((p) => { const n = NETWORKS[p.network === 'Base' ? 'base' : 'ethereum']; return <li key={p.id}>
      <div className="row"><strong>{name(p)}</strong><Fig>${full(p.usd)}</Fig></div>
      <div className="bar" style={{ width: w(p.usd, s.debt), background: PLACE_TONE[p.id] }} />
      <p className="small dim">{p.note} <Out href={`${n.explorer}/address/${p.address}`}><span className="mono">{shortHex(p.address)}</span></Out></p></li>; })}</ul></li></ul>;
}
