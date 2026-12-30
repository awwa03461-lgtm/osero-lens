import { RULES_1_0, RULES_1_1, YIELD_PLUS, type NetworkId, type PlaceId, type RuleSet } from './rules';

export const DAY = 86_400;
export type PositionKey = `${PlaceId}:${NetworkId}`;

/** `units` are vault shares (or sUSDS); the valuation callback turns them into US dollars. */
export type DropsEvent =
  | { t: number; key: PositionKey; kind: 'in' | 'out'; units: number }
  | { t: number; key: PositionKey; kind: 'tag' | 'untag' };

export interface Tranche { id: number; openedAt: number; units: number; eligibleDays: number }
export interface DayResult { day: string; drops: number; /** Dollars times place multiplier, before tenure. */ base: number; countedUsd: number; eligible: boolean; byKey: Partial<Record<PositionKey, number>>; rules: '1.0' | '1.1' }
export interface PositionState { key: PositionKey; tagged: boolean; untaggedAt: number | null; tranches: Tranche[] }
export interface DropsResult {
  total: number;
  byKey: Partial<Record<PositionKey, number>>;
  days: DayResult[];
  /** One-off credit booked on 12 January 2027 under section 13.4 of version 1.1. */
  yieldPlusCredit: number;
  positions: PositionState[];
}
export interface EngineOptions {
  /** Exclusive end: only UTC days that are fully before this moment are counted. */
  until: number;
  usdPerUnit: (key: PositionKey, at: number, openedAt: number) => number;
  leverage?: (place: PlaceId, day: string) => number;
}

export const toDay = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);
export const fromDay = (day: string) => Date.parse(`${day}T00:00:00Z`) / 1000;
const placeOf = (key: PositionKey) => key.slice(0, key.indexOf(':')) as PlaceId;

export function tenure(eligibleDays: number, rules: Pick<RuleSet, 'eligibleDaysToMax' | 'maxTenure'> = RULES_1_1): number {
  return Math.min(1 + eligibleDays / rules.eligibleDaysToMax, rules.maxTenure);
}

type Live = Tranche & { integral: number };
interface Book { key: PositionKey; place: PlaceId; tagged: boolean; untaggedAt: number | null; tranches: Live[]; since: number }

function integrate(book: Book, to: number, countsFrom: number | null) {
  if (book.tagged && countsFrom !== null) {
    const from = Math.max(book.since, countsFrom);
    if (to > from) for (const tr of book.tranches) tr.integral += tr.units * (to - from);
  }
  book.since = to;
}

/** Last in, first out inside one Counted Place on one network. Dust from rounding is ignored. */
function withdraw(book: Book, units: number) {
  let left = units;
  while (left > 0 && book.tranches.length) {
    const top = book.tranches[book.tranches.length - 1]!;
    const take = Math.min(top.units, left);
    top.units -= take;
    left -= take;
    if (top.units <= 1e-12) {
      // Keep what it earned earlier today, then let the day close remove it.
      if (top.integral > 0) { top.units = 0; const i = book.tranches.pop()!; spent(book).push(i); }
      else book.tranches.pop();
    }
  }
}
const spentMap = new WeakMap<Book, Live[]>();
const spent = (b: Book) => { let s = spentMap.get(b); if (!s) spentMap.set(b, (s = [])); return s; };

function run(events: DropsEvent[], opts: EngineOptions, rulesFor: (day: string) => RuleSet): Omit<DropsResult, 'yieldPlusCredit'> {
  const sorted = events.map((e, i) => ({ e, i })).sort((a, b) => a.e.t - b.e.t || a.i - b.i).map((x) => x.e);
  const books = new Map<PositionKey, Book>();
  const days: DayResult[] = [];
  const byKey: DropsResult['byKey'] = {};
  let total = 0, next = 0, ids = 0;
  if (!sorted.length) return { total, byKey, days, positions: [] };

  const book = (key: PositionKey, t: number): Book => {
    let b = books.get(key);
    if (!b) {
      const place = placeOf(key);
      b = { key, place, tagged: !RULES_1_1.places[place].needsTag, untaggedAt: null, tranches: [], since: t };
      books.set(key, b);
    }
    return b;
  };
  const apply = (e: DropsEvent, rules: RuleSet) => {
    const b = book(e.key, e.t);
    const from = rules.places[b.place].countsFrom;
    integrate(b, e.t, from === null ? null : fromDay(from));
    if (e.kind === 'in') { if (e.units > 0) b.tranches.push({ id: ++ids, openedAt: e.t, units: e.units, eligibleDays: 0, integral: 0 }); }
    else if (e.kind === 'out') withdraw(b, e.units);
    else if (e.kind === 'untag') { if (b.tagged) { b.tagged = false; b.untaggedAt = e.t; } }
    else if (!b.tagged) {
      if (b.untaggedAt !== null) {
        const keep = Math.max(0, 1 - (e.t - b.untaggedAt) / DAY / rules.retagDecayDays);
        for (const tr of b.tranches) tr.eligibleDays = Math.min(tr.eligibleDays, rules.eligibleDaysToMax) * keep;
      }
      b.tagged = true; b.untaggedAt = null;
    }
  };

  const firstDay = Math.floor(sorted[0]!.t / DAY) * DAY;
  for (let start = firstDay; start + DAY <= opts.until; start += DAY) {
    const day = toDay(start), rules = rulesFor(day), end = start + DAY;
    while (next < sorted.length && sorted[next]!.t < end) apply(sorted[next++]!, rules);
    let counted = 0;
    const rows: { b: Book; tr: Live; usd: number }[] = [];
    for (const b of books.values()) {
      const from = rules.places[b.place].countsFrom;
      integrate(b, end, from === null ? null : fromDay(from));
      for (const tr of [...b.tranches, ...spent(b)]) {
        if (tr.integral > 0) { const usd = (tr.integral / DAY) * opts.usdPerUnit(b.key, start + DAY / 2, tr.openedAt); counted += usd; rows.push({ b, tr, usd }); }
      }
    }
    // The threshold uses deposits without leverage (section 6.7).
    const eligible = counted + 1e-9 >= rules.minimumBalanceUsd;
    const result: DayResult = { day, drops: 0, base: 0, countedUsd: counted, eligible, byKey: {}, rules: rules.version };
    for (const { b, tr, usd } of rows) {
      if (eligible) {
        const place = rules.places[b.place];
        const m = place.multiplier === 'leverage'
          ? Math.min(Math.max(opts.leverage?.(b.place, day) ?? 0, 0), place.leverageCap ?? Infinity)
          : place.multiplier;
        const drops = usd * tenure(tr.eligibleDays, rules) * m;
        result.drops += drops; result.base += usd * m;
        result.byKey[b.key] = (result.byKey[b.key] ?? 0) + drops;
        byKey[b.key] = (byKey[b.key] ?? 0) + drops;
        tr.eligibleDays += 1;
      }
      tr.integral = 0;
    }
    for (const b of books.values()) spentMap.delete(b);
    total += result.drops;
    if (counted > 0) days.push(result);
  }
  // Events of the still-open day change the position shown now, but earn nothing yet.
  const openRules = rulesFor(toDay(opts.until));
  while (next < sorted.length && sorted[next]!.t < opts.until) apply(sorted[next++]!, openRules);
  const positions = [...books.values()].map((b) => ({
    key: b.key, tagged: b.tagged, untaggedAt: b.untaggedAt,
    tranches: b.tranches.map(({ integral: _drop, ...tr }) => ({ ...tr })),
  }));
  return { total, byKey, days, positions };
}

/**
 * Counts every full UTC day with the rules in force on that day, then books the
 * one-off Yield+ credit once 12 January 2027 has been reached. The credit can
 * only add: other places keep the result they had under version 1.0.
 */
export function computeDrops(events: DropsEvent[], opts: EngineOptions): DropsResult {
  const inForce = run(events, opts, (day) => (day >= RULES_1_1.effectiveFrom ? RULES_1_1 : RULES_1_0));
  const switchDay = fromDay(RULES_1_1.effectiveFrom);
  const hasYieldPlus = events.some((e) => YIELD_PLUS.includes(placeOf(e.key)));
  if (opts.until < switchDay || !hasYieldPlus) return { ...inForce, yieldPlusCredit: 0 };

  const recalculated = run(events, opts, () => RULES_1_1);
  const isYield = (k: PositionKey) => YIELD_PLUS.includes(placeOf(k));
  const creditByKey: DropsResult['byKey'] = {};
  let credit = 0;
  const sumBefore = (r: { days: DayResult[] }, k: PositionKey) =>
    r.days.reduce((s, d) => (d.day < RULES_1_1.effectiveFrom ? s + (d.byKey[k] ?? 0) : s), 0);
  for (const k of new Set(events.map((e) => e.key).filter(isYield))) {
    const diff = Math.max(0, sumBefore(recalculated, k) - sumBefore(inForce, k));
    if (diff) { creditByKey[k] = diff; credit += diff; }
  }
  // From the switch on, Yield+ tranches carry the recalculated tenure.
  const days = inForce.days.map((d) => ({ ...d, byKey: { ...d.byKey } }));
  const later = new Map(recalculated.days.map((d) => [d.day, d]));
  const byKey = { ...inForce.byKey };
  for (const d of days) {
    if (d.day < RULES_1_1.effectiveFrom) continue;
    const r = later.get(d.day);
    if (r) d.base = r.base;
    for (const k of Object.keys(d.byKey) as PositionKey[]) {
      if (!isYield(k)) continue;
      const delta = (r?.byKey[k] ?? 0) - (d.byKey[k] ?? 0);
      d.byKey[k] = (d.byKey[k] ?? 0) + delta; d.drops += delta; byKey[k] = (byKey[k] ?? 0) + delta;
    }
  }
  for (const [k, v] of Object.entries(creditByKey) as [PositionKey, number][]) byKey[k] = (byKey[k] ?? 0) + v;
  const positions = inForce.positions.map((p) => (isYield(p.key) ? recalculated.positions.find((q) => q.key === p.key) ?? p : p));
  const total = Object.values(byKey).reduce<number>((s, v) => s + (v ?? 0), 0);
  return { total, byKey, days, yieldPlusCredit: credit, positions };
}

/** The same position counted with one rule set on every day. Used to compare versions, never as an estimate. */
export const computeWithRules = (events: DropsEvent[], opts: EngineOptions, rules: RuleSet) => run(events, opts, () => rules).total;

export interface NowSummary {
  countedUsd: number; dropsPerDay: number; blendedTenure: number; eligible: boolean;
  /** ISO day on which every current tranche has reached the maximum, if nothing changes. */
  maxTenureDay: string | null;
}

/** What the current position collects over the next full day if nothing changes. */
export function summarizeNow(result: DropsResult, now: number, opts: Pick<EngineOptions, 'usdPerUnit' | 'leverage'>): NowSummary {
  const day = toDay(now), rules = day >= RULES_1_1.effectiveFrom ? RULES_1_1 : RULES_1_0;
  let usd = 0, base = 0, drops = 0, missing = 0;
  for (const p of result.positions) {
    const place = rules.places[placeOf(p.key)];
    if (!p.tagged || place.countsFrom === null || day < place.countsFrom) continue;
    const m = place.multiplier === 'leverage' ? Math.min(opts.leverage?.(place.id, day) ?? 0, place.leverageCap ?? Infinity) : place.multiplier;
    for (const tr of p.tranches) {
      const v = tr.units * opts.usdPerUnit(p.key, now, tr.openedAt);
      usd += v; base += v * m; drops += v * m * tenure(tr.eligibleDays, rules);
      if (v > 0.01) missing = Math.max(missing, rules.eligibleDaysToMax - tr.eligibleDays);
    }
  }
  const eligible = usd >= rules.minimumBalanceUsd;
  return {
    countedUsd: usd, eligible, dropsPerDay: eligible ? drops : 0, blendedTenure: base > 0 ? drops / base : 1,
    maxTenureDay: eligible && base > 0 ? toDay(Math.floor(now / DAY) * DAY + Math.ceil(Math.max(0, missing)) * DAY) : null,
  };
}
