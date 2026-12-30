'use client';
import { useMemo, useState } from 'react';
import { Planner, PLACE_KEYS, keyLabel, stepsToEvents } from './drops-tools';
import { Section, Fig } from './ui';
import { computeDrops, computeWithRules, DAY, fromDay, toDay, type PositionKey } from '@/lib/drops/engine';
import { RULES_1_0, RULES_1_1, type PlaceId } from '@/lib/drops/rules';
import type { MarketData } from '@/lib/valuation';
import { date, full } from '@/lib/format';
const isYield = (k: string) => k.startsWith('gousd');
export function Lab({ market, now }: { market: MarketData; now: number }) {
  const [amount, setAmount] = useState('1000'), [day, setDay] = useState(toDay(now)), [key, setKey] = useState<PositionKey>('savings:ethereum'), [lev, setLev] = useState('3');
  const usd = Number(amount.replace(/[, $]/g, '')), leverage = Math.min(5, Math.max(1, Number(lev) || 1)), first = '2026-06-29', limit = toDay(now + 365 * DAY);
  const bad = !(usd > 0) ? 'Enter an amount above zero.' : !/^\d{4}-\d\d-\d\d$/.test(day) || day < first || day > limit ? `Choose a day from ${date(first)} to ${date(limit)}.` : '';
  const events = useMemo(() => (bad ? [] : stepsToEvents([{ id: 1, act: 'add', usd, day, key }], market)), [bad, usd, day, key, market]);
  const c = useMemo(() => {
    if (!events.length) return null;
    const end = Math.max(fromDay('2027-02-11'), fromDay(day) + 30 * DAY), opts = { until: end, usdPerUnit: () => 1, leverage: (_: PlaceId) => leverage }, e = events.map((x) => ('units' in x ? { ...x, units: usd } : x));
    return { end, only10: computeWithRules(e, opts, RULES_1_0), only11: computeWithRules(e, opts, RULES_1_1), real: computeDrops(e, opts) };
  }, [events, day, usd, leverage]);
  return <>
    <Section title="Your position" note="Nothing is saved or sent. Everything is calculated on your device.">
      <div className="form">
        <label className="field">Amount in dollars<input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
        <label className="field">Deposit day<input type="date" min={first} max={limit} value={day} onChange={(e) => setDay(e.target.value)} /></label>
        <label className="field">Place<select value={key} onChange={(e) => setKey(e.target.value as PositionKey)}>{PLACE_KEYS.map((k) => <option key={k} value={k}>{keyLabel(k)}</option>)}</select></label>
        {isYield(key) && <label className="field">Leverage you assume<input inputMode="decimal" value={lev} onChange={(e) => setLev(e.target.value)} /></label>}
      </div>
      {bad && <p className="err" role="alert">{bad}</p>}
      {key === 'flex-borrow:ethereum' && <p className="note small">Flex Borrow counts the Yearn shares you post as collateral. If their value falls too far, they can be sold to repay your loan.</p>}
      {isYield(key) && <p className="note small">The curator changes leverage every day, and it can also be 1x. Your number is an assumption. The terms count 5x at most and exclude residents of the EEA, the UK and the US.</p>}
    </Section>
    {!bad && <><Section title="Plan changes" note="Add deposits and withdrawals to see what they do. Newest money leaves first."><Planner key={`${key}${day}${usd}`} events={events} market={market} now={Math.max(now, fromDay(day))} leverage={isYield(key) ? leverage : undefined} heading="Add or withdraw later" /></Section>
      {c && <Section title="Version 1.0 and 1.1" note={`The same deposit, counted until ${date(toDay(c.end - DAY))}.`}>
        <table><tbody><tr><td>If only 1.0 existed</td><td className="r"><Fig kind="estimated">{full(c.only10)}</Fig></td></tr><tr><td>If only 1.1 existed</td><td className="r"><Fig kind="estimated">{full(c.only11)}</Fig></td></tr><tr className="sum"><td>As the rules really apply</td><td className="r"><Fig kind="estimated">{full(c.real.total)}</Fig></td></tr></tbody></table>
        <p className="dim">{c.real.yieldPlusCredit > 0 ? `Includes ${full(c.real.yieldPlusCredit)} Drops from the one-off Yield+ credit on 12 January 2027.` : Math.abs(c.only10 - c.only11) < 1 ? 'Both versions give the same result here. They differ only for Yield+ days before 12 January 2027.' : 'The versions differ because Yield+ days before 12 January 2027 count differently.'} The savings rate is left out of this comparison.</p></Section>}</>}
  </>;
}
