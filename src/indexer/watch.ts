import { createHash } from 'node:crypto';
import type { Ctx } from './sync';
import { saveSnapshot } from './sync';
import { readFoundry } from '../lib/foundry';
import { buildMovements, movementFilters, MOVEMENT_NETWORKS } from '../lib/movements';
import { fromDay } from '../lib/drops/engine';
import { WATCHED, extractFacts, pageText } from '../lib/drift';

export async function snapshotFoundry(c: Ctx) { const f = await readFoundry(c.rpc); await saveSnapshot(c.db, 'foundry', f.asOf, f, true); }

export async function watchPages(c: Ctx, get: typeof fetch = fetch) {
  const failed: string[] = [];
  for (const w of WATCHED) {
    try {
      const res = await get(w.url, { headers: { 'user-agent': 'OseroLens/1.0 (independent, read-only)' }, signal: AbortSignal.timeout(20_000) });
      if (!res.ok) throw new Error(`answered ${res.status}`);
      const text = pageText(await res.text());
      if (text.length < 200) throw new Error('page came back empty');
      const facts = extractFacts(w.id, text, createHash('sha256').update(text).digest('hex'));
      await c.db.q('insert into watched_pages (url, hash, facts) values ($1,$2,$3::text::jsonb) on conflict (url, hash) do update set last_seen = now(), facts = excluded.facts', [w.url, facts.textHash, JSON.stringify(facts)]);
    } catch (e) { failed.push(`${w.label}: ${(e as Error).message}`); }
  }
  if (failed.length) throw new Error(`Pages not read: ${failed.join('; ')}`);
}

export async function snapshotMovements(c: Ctx) {
  const parts = [];
  for (const n of MOVEMENT_NETWORKS) {
    const end = (await c.hs.height(n)) - n.confirmations, logs = [];
    for (let from = await c.rpc.blockAt(n, fromDay('2026-06-23')); from < end;) { const p = await c.hs.page(n, from, end, movementFilters(n.id as 'ethereum' | 'base')); logs.push(...p.logs); from = p.nextBlock; }
    parts.push({ network: n, logs });
  }
  const asOf = Math.floor(Date.now() / 1000);
  await saveSnapshot(c.db, 'movements', asOf, buildMovements(parts, asOf), true);
}
