import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export type Row = Record<string, any>;
export interface Db {
  q<T extends Row = Row>(text: string, params?: unknown[]): Promise<T[]>;
  tx<T>(fn: (db: Db) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}
export async function openPostgres(url: string, max = 4): Promise<Db> {
  const { default: postgres } = await import('postgres');
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
  // Pooled connections (Neon) do not support named prepared statements.
  const sql = postgres(url, { max, prepare: false, ssl: local ? false : 'require', idle_timeout: 20, connect_timeout: 15, onnotice: () => {} });
  const wrap = (s: any): Db => ({
    q: async (text, params = []) => [...(await s.unsafe(text, params as any[]))] as any,
    tx: (fn) => (s.begin ? s.begin((t: any) => fn(wrap(t))) : fn(wrap(s))),
    close: () => sql.end({ timeout: 5 }),
  });
  return wrap(sql);
}
export async function migrate(db: Db): Promise<void> {
  const text = readFileSync(join(process.cwd(), 'db/schema.sql'), 'utf8').replace(/--.*$/gm, '');
  for (const stmt of text.split(';').map((s) => s.trim()).filter(Boolean)) await db.q(stmt);
}
let shared: Promise<Db> | null = null;
/** Read side of the site. `null` when no database is configured. */
export function siteDb(): Promise<Db> | null {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  return (shared ??= openPostgres(url, 2).catch((e) => { shared = null; throw e; }));
}
