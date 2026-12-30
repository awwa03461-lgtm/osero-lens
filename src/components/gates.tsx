import type { Gate } from '@/indexer/publish';
import type { Coverage } from '@/indexer/sync';
import { NETWORKS } from '@/lib/registry';
import { full, time } from '@/lib/format';
export function Gates({ gates }: { gates: Gate[] }) { return <table className="stack"><thead><tr><th>Check</th><th>Result</th><th>Detail</th></tr></thead><tbody>{gates.map((g) => <tr key={g.name}><td>{g.name}</td><td data-l="Result"><span className={`st ${g.passed ? 'pass' : ''}`}>{g.passed ? 'Passed' : 'Not yet'}</span></td><td data-l="Detail" className="dim">{g.detail}</td></tr>)}</tbody></table>; }
export function CoverageTable({ rows }: { rows: Coverage[] }) {
  return <table className="stack"><thead><tr><th>Network</th><th>Blocks read</th><th className="r">Gaps</th><th>Last progress</th></tr></thead><tbody>{rows.map((c) => { const n = Object.values(NETWORKS).find((x) => x.chainId === c.chainId)!, p = c.head ? Math.min(1, (c.cursor - c.start) / Math.max(1, c.head - c.start)) : 0; return <tr key={c.stream}><td>{n.label}</td><td data-l="Blocks read" style={{ minWidth: 200 }}>{(Math.floor(p * 1000) / 10).toFixed(1)}%<div className="meter plain slim"><div style={{ width: `${p * 100}%` }} /></div><span className="small">{full(c.start)} to {full(c.cursor)}</span></td><td className="r" data-l="Gaps">{c.gaps.length}</td><td data-l="Last progress">{time(c.updatedAt)}{c.error && <span className="small">The last try failed. It continues from the saved block.</span>}</td></tr>; })}</tbody></table>;
}
