import { openPostgres, migrate } from '../server/db';
import { HyperSync } from '../lib/sources/hypersync';
import { Rpc } from '../lib/sources/rpc';
import { NETWORKS, NETWORK_IDS } from '../lib/registry';
import { syncAll, coverage, repairGaps, type Ctx } from './sync';
import { crossCheckEvents, publishCapital } from './publish';
import { watchPages, snapshotFoundry, snapshotMovements } from './watch';

const [command = 'help', ...flags] = process.argv.slice(2);
const flag = (k: string, d: number) => Number(flags.find((f) => f.startsWith(`--${k}=`))?.split('=')[1] ?? d);
const need = (k: string): string => { const v = process.env[k]; if (!v) { console.error(`Missing ${k}. See docs/SETUP.md.`); process.exit(2); } return v; };
const log = (m: string) => console.log(`${new Date().toISOString().slice(11, 19)} ${m}`);

async function main() {
  const deadline = Date.now() + flag('budget-minutes', 20) * 60_000, rpc = new Rpc();
  const hs = new HyperSync({ token: need('ENVIO_API_TOKEN'), waitUntil: deadline, onWait: (s) => log(`rate budget used up, waiting ${s} seconds`) });
  if (command === 'doctor') {
    let bad = 0;
    for (const id of NETWORK_IDS) {
      const n = NETWORKS[id];
      for (const [name, fn] of [['HyperSync', () => hs.height(n)], ['RPC', () => rpc.blockNumber(n)]] as const)
        try { log(`ok    ${n.label.padEnd(9)} ${name.padEnd(9)} block ${await fn()}`); } catch (e) { bad++; log(`FAIL  ${n.label.padEnd(9)} ${name.padEnd(9)} ${(e as Error).message}`); }
    }
    try { const db = await openPostgres(need('DATABASE_URL')); await db.q('select 1'); await db.close(); log('ok    Database'); } catch (e) { bad++; log(`FAIL  Database: ${(e as Error).message}`); }
    process.exit(bad ? 1 : 0);
  }
  const db = await openPostgres(need('DATABASE_URL'));
  const ctx: Ctx = { db, hs, rpc, log, deadline, marketFrom: flag('market-from', 20_600_000) };
  try {
    if (command === 'migrate') { await migrate(db); log('Database is ready'); }
    else if (command === 'sync') {
      await migrate(db);
      const fixed = await repairGaps(ctx); if (fixed) log(`Repaired ${fixed} gaps`);
      const r = await syncAll(ctx);
      for (const step of [() => snapshotFoundry(ctx), () => snapshotMovements(ctx), () => watchPages(ctx)]) await step().catch((e) => log(`note: ${(e as Error).message}`)); // side data, never blocks the history
      const { gates } = await publishCapital(ctx);
      for (const g of gates) log(`${g.passed ? 'pass' : 'hold'}  ${g.name}: ${g.detail}`);
      log(r.complete ? 'History is up to date' : 'Time budget used or a network failed. The next run continues from the saved block.');
      for (const f of r.failed) log(`problem: ${f}`);
      if (r.failed.length) process.exitCode = 1;
    } else if (command === 'verify') {
      const g = await crossCheckEvents(ctx, flag('windows', 12)); log(`${g.passed ? 'pass' : 'FAIL'}  ${g.name}: ${g.detail}`);
      for (const x of (await publishCapital(ctx)).gates) log(`${x.passed ? 'pass' : 'hold'}  ${x.name}: ${x.detail}`);
      if (!g.passed) process.exitCode = 1;
    } else if (command === 'coverage') console.table((await coverage(db)).map((s) => ({ stream: s.stream, from: s.start, to: s.cursor, head: s.head, gaps: s.gaps.length, done: s.head ? `${Math.min(100, ((s.cursor - s.start) / Math.max(1, s.head - s.start)) * 100).toFixed(1)}%` : '?' })));
    else console.log('Commands: doctor, migrate, sync, verify, coverage');
  } finally { await db.close(); }
}
main().catch((e) => { console.error(`Stopped: ${(e as Error).message}`); process.exit(1); });
