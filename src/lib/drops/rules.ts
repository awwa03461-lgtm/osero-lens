/**
 * Osero Drops rules as published by the Osero Foundation, kept as two separate
 * rule sets. A day is always evaluated with the rule set in force on that day.
 *
 * 1.0  effective 2026-12-22  https://www.osero.com/legal/drops-terms-of-service/1.0
 * 1.1  effective 2027-01-12  https://www.osero.com/legal/drops-terms-of-service/1.1
 */
export type PlaceId = 'savings' | 'gousdc' | 'gousdt' | 'yearn-usds1' | 'flex-susds' | 'flex-borrow';
export type NetworkId = 'ethereum' | 'optimism' | 'unichain' | 'base' | 'arbitrum';

export interface PlaceRule {
  id: PlaceId;
  label: string;
  operator: 'Osero' | 'Gauntlet' | 'Yearn' | 'Flex';
  /** A fixed multiplier, or the strategy's leverage for the day up to `leverageCap`. */
  multiplier: number | 'leverage';
  leverageCap?: number;
  /** First UTC day counted. `null` means the place is not a Counted Place in this version. */
  countsFrom: string | null;
  /** Whether counting depends on the Osero referral tag of the wallet on that network. */
  needsTag: boolean;
}

export interface RuleSet {
  version: '1.0' | '1.1';
  effectiveFrom: string;
  /** Exclusive end, `null` while there is no successor. */
  effectiveUntil: string | null;
  url: string;
  seasonStart: string;
  minimumBalanceUsd: number;
  eligibleDaysToMax: number;
  maxTenure: number;
  retagDecayDays: number;
  places: Record<PlaceId, PlaceRule>;
}

const common = {
  seasonStart: '2026-06-29',
  minimumBalanceUsd: 100,
  eligibleDaysToMax: 300,
  maxTenure: 2,
  retagDecayDays: 10,
} as const;

const sharedPlaces = {
  savings: { id: 'savings', label: 'Osero Savings', operator: 'Osero', multiplier: 1, countsFrom: '2026-06-29', needsTag: true },
  'yearn-usds1': { id: 'yearn-usds1', label: 'Yearn USDS-1 vault', operator: 'Yearn', multiplier: 1, countsFrom: '2026-12-22', needsTag: false },
  'flex-susds': { id: 'flex-susds', label: 'Flex Osero sUSDS yVault', operator: 'Flex', multiplier: 3, countsFrom: '2026-12-22', needsTag: false },
  'flex-borrow': { id: 'flex-borrow', label: 'Flex Borrow collateral', operator: 'Flex', multiplier: 2, countsFrom: '2026-12-22', needsTag: false },
} satisfies Partial<Record<PlaceId, PlaceRule>>;

const yieldPlus = (usdcFrom: string, usdtFrom: string | null) =>
  ({
    gousdc: { id: 'gousdc', label: 'Yield+ USDC (goUSDC)', operator: 'Gauntlet', multiplier: 'leverage', leverageCap: 5, countsFrom: usdcFrom, needsTag: false },
    gousdt: { id: 'gousdt', label: 'Yield+ USDT (goUSDT)', operator: 'Gauntlet', multiplier: 'leverage', leverageCap: 5, countsFrom: usdtFrom, needsTag: false },
  }) satisfies Partial<Record<PlaceId, PlaceRule>>;

export const RULES_1_0: RuleSet = {
  version: '1.0',
  effectiveFrom: '2026-12-22',
  effectiveUntil: '2027-01-12',
  url: 'https://www.osero.com/legal/drops-terms-of-service/1.0',
  ...common,
  places: { ...sharedPlaces, ...yieldPlus('2026-12-22', null) },
};

export const RULES_1_1: RuleSet = {
  version: '1.1',
  effectiveFrom: '2027-01-12',
  effectiveUntil: null,
  url: 'https://www.osero.com/legal/drops-terms-of-service/1.1',
  ...common,
  places: { ...sharedPlaces, ...yieldPlus('2026-08-20', '2026-08-20') },
};

export const RULE_SETS = [RULES_1_0, RULES_1_1] as const;
export const YIELD_PLUS: readonly PlaceId[] = ['gousdc', 'gousdt'];

/** Version 1.0 also governs the counted days before it was published (Season 1 started earlier). */
export function rulesForDay(day: string): RuleSet {
  return day >= RULES_1_1.effectiveFrom ? RULES_1_1 : RULES_1_0;
}
