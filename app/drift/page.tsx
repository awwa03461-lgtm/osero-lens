import type { Metadata } from 'next';
import { AsOf, Csv, Out, Section } from '@/components/ui';
import { getDrift } from '@/server/data';
import { WATCHED } from '@/lib/drift';
import { date } from '@/lib/format';
export const metadata: Metadata = { title: 'Drift Watch', description: 'Where Osero documentation and the chain say different things.' };
export const revalidate = 600;
const WORD = { differs: 'Differs', agrees: 'Agrees', unknown: 'Unknown' } as const;
export default async function Drift() {
  const d = await getDrift(), n = d.rows.filter((r) => r.status === 'differs').length;
  return <>
    <h1>Drift Watch</h1>
    <p className="lead">Documentation ages. This page puts what Osero&rsquo;s pages say next to what the chain says. A difference usually means a page is behind, not that something is wrong.</p>
    {d.chainAsOf && <AsOf at={d.chainAsOf} />}
    <Section title={d.chainAsOf ? `${n} of ${d.rows.length} differ` : 'Comparison'} note={d.chainAsOf ? 'Osero’s own docs say the chain is right when the two disagree.' : 'The chain could not be read, so nothing is compared.'}>
      <table className="stack"><thead><tr><th>Topic</th><th>Documentation</th><th>Chain</th><th>Result</th></tr></thead><tbody>{d.rows.map((r) => <tr key={r.id}><td>{r.topic}</td><td data-l="Documentation">{r.documented}<span className="small"><Out href={r.source.url}>{r.source.label}</Out>{r.readAt && `, read ${date(r.readAt)}`}</span></td><td data-l="Chain">{r.observed}</td><td data-l="Result"><span className={`st ${r.status}`}>{WORD[r.status]}</span></td></tr>)}</tbody></table>
      <p className="links"><Csv name="drift" /></p>
    </Section>
    <Section title="Watched pages" note="Read once per sync. Only a fingerprint and the compared values are stored, not the text.">
      <table className="stack"><thead><tr><th>Page</th><th>This version since</th><th>Last read</th><th className="r">Versions seen</th></tr></thead><tbody>{WATCHED.map((w) => { const c = d.changes.find((x) => x.id === w.id); return <tr key={w.id}><td><Out href={w.url.replace(/\.md$/, '')}>{w.label}</Out></td><td data-l="This version since">{c ? date(c.firstSeen) : 'Watching starts with the first sync'}</td><td data-l="Last read">{c ? date(c.lastSeen) : '30 Dec 2026, by hand'}</td><td className="r" data-l="Versions seen">{c?.versions ?? 1}</td></tr>; })}</tbody></table>
    </Section>
    <Section title="Found an error?"><p>Drift Watch is not a complaint list. If a page is updated, its row turns to &ldquo;Agrees&rdquo; at the next sync without anyone editing this site.</p></Section>
  </>;
}
