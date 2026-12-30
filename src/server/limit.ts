import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
const salt = randomBytes(16), seen = new Map<string, { n: number; reset: number }>();
/** Twelve checks a minute per connection. Only a salted hash is held, in memory, for one minute. */
export function allow(ip: string, max = 12): boolean {
  const now = Date.now(), k = createHash('sha256').update(salt).update(ip).digest('base64').slice(0, 22);
  if (seen.size > 5000) for (const [x, v] of seen) if (v.reset < now) seen.delete(x);
  const e = seen.get(k);
  if (!e || e.reset < now) { seen.set(k, { n: 1, reset: now + 60_000 }); return true; }
  return ++e.n <= max;
}
