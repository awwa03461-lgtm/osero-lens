import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { computeDrops, summarizeNow, tenure, fromDay, DAY, type DropsEvent } from '../src/lib/drops/engine';

const cases = JSON.parse(readFileSync(new URL('./vectors.json', import.meta.url), 'utf8')) as {
  title: string; events: DropsEvent[]; until: number; leverage: number; total: number; byKey: Record<string, number>;
}[];
const usd = () => 1;

describe('Drops engine against the independent Python oracle', () => {
  it.each(cases.map((c) => [c.title, c] as const))('%s', (_t, c) => {
    const r = computeDrops(c.events, { until: c.until, usdPerUnit: usd, leverage: () => c.leverage });
    const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThanOrEqual(1e-6 * Math.max(1, Math.abs(b)));
    near(r.total, c.total);
    for (const [k, v] of Object.entries(c.byKey)) near((r.byKey as Record<string, number>)[k] ?? 0, v);
  });
});

describe('published worked numbers', () => {
  const S = 'savings:ethereum' as const, A = fromDay('2026-06-29');
  const hold = (usdAmount: number, days: number) =>
    computeDrops([{ t: A, key: S, kind: 'tag' }, { t: A, key: S, kind: 'in', units: usdAmount }], { until: A + days * DAY, usdPerUnit: usd }).total;
  it('matches the report', () => {
    expect(hold(500, 180)).toBeCloseTo(116_850, 4);
    expect(hold(10_000, 10)).toBeCloseTo(101_500, 4);
  });
  it('agrees with the two examples in the official announcement of 22 December 2026', () => {
    const D = fromDay('2026-12-22'), Y = 'gousdc:ethereum' as const;
    const late = computeDrops([{ t: D + 15 * 3600, key: S, kind: 'tag' }, { t: D + 15 * 3600, key: S, kind: 'in', units: 150 }], { until: D + 2 * DAY, usdPerUnit: usd }).days;
    expect(late.map((d) => [d.eligible, d.countedUsd, d.drops])).toEqual([[false, 56.25, 0], [true, 150, 150]]); // $150 at 15:00 averages about $56
    const both = computeDrops([{ t: D, key: S, kind: 'tag' }, { t: D, key: S, kind: 'in', units: 60 }, { t: D, key: Y, kind: 'tag' }, { t: D, key: Y, kind: 'in', units: 60 }], { until: D + DAY, usdPerUnit: usd, leverage: () => 1 }).days;
    expect(both[0]).toMatchObject({ eligible: true, countedUsd: 120 }); // $60 in Savings and $60 in Yield+
  });
  it('tenure is 1.10x after 30 eligible days and 2.00x after 300', () => {
    expect(tenure(30)).toBeCloseTo(1.1, 12); expect(tenure(300)).toBe(2); expect(tenure(900)).toBe(2);
  });
  it('splitting a balance does not change the result', () => { expect(hold(500, 90) * 2).toBeCloseTo(hold(1000, 90), 6); });
  it('uses the value of each day', () => {
    const grow = (_: string, at: number) => 1 + (at - A) / DAY / 1000;
    let expected = 0; for (let d = 0; d < 50; d++) expected += 1000 * (1 + (d + 0.5) / 1000) * (1 + d / 300);
    const r = computeDrops([{ t: A, key: S, kind: 'tag' }, { t: A, key: S, kind: 'in', units: 1000 }], { until: A + 50 * DAY, usdPerUnit: grow });
    expect(r.total).toBeCloseTo(expected, 6);
  });
  it('summary names the day on which the maximum is reached', () => {
    const now = A + 10 * DAY;
    const r = computeDrops([{ t: A, key: S, kind: 'tag' }, { t: A, key: S, kind: 'in', units: 1000 }], { until: now, usdPerUnit: usd });
    expect(summarizeNow(r, now, { usdPerUnit: usd })).toMatchObject({ maxTenureDay: '2027-04-25', eligible: true });
  });
});
