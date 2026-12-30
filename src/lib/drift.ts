import type { FoundryState } from './foundry';

/** Facts pulled out of public Osero pages. Only these values and a hash are kept, never the page text. */
export const WATCHED = [
  { id: 'contracts', label: 'Docs: Deployed Contracts', url: 'https://docs.osero.com/osero-foundry/deployed-contracts/deployed-contracts.md' },
  { id: 'venues', label: 'Docs: Approved Venues', url: 'https://docs.osero.com/osero-foundry/deployed-contracts/approved-venues.md' },
  { id: 'spells', label: 'Docs: Spell History', url: 'https://docs.osero.com/osero-foundry/deployed-contracts/spell-history.md' },
  { id: 'drops10', label: 'Drops Terms 1.0', url: 'https://www.osero.com/legal/drops-terms-of-service/1.0' },
  { id: 'drops11', label: 'Drops Terms 1.1', url: 'https://www.osero.com/legal/drops-terms-of-service/1.1' },
] as const;
export type WatchedId = (typeof WATCHED)[number]['id'];
export interface PageFacts { textHash: string; ceiling?: number; step?: number; hasTestFacility?: boolean; novemberPending?: boolean; hasDecemberSpell?: boolean; versions?: string[] }

export function pageText(raw: string): string {
  return raw.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#x27;|&#39;/g, "'").replace(/\s+/g, ' ').trim();
}
const amount = (s?: string) => (s ? Number(s.replace(/,/g, '')) : undefined);
export function extractFacts(id: WatchedId, text: string, textHash: string): PageFacts {
  const f: PageFacts = { textHash };
  if (id === 'contracts') {
    f.ceiling = amount(/up to ([\d,]+) USDS/i.exec(text)?.[1]); f.step = amount(/steps of ([\d,]+) USDS/i.exec(text)?.[1]);
  } else if (id === 'venues') f.hasTestFacility = /NFAT|0x02Cb9629B0806b11202C59433eCe4e664C521128/i.test(text);
  else if (id === 'spells') { const row = /nov(?:ember)? 19[\s\S]{0,300}/i.exec(text)?.[0]; f.novemberPending = row ? /pending/i.test(row) : undefined; f.hasDecemberSpell = /December 3, 2026/i.test(text); }
  else f.versions = [...new Set([...text.matchAll(/Version (\d+\.\d+)/g)].map((m) => m[1]!))].sort();
  return f;
}

export interface DriftRow { id: string; topic: string; documented: string; observed: string; status: 'differs' | 'agrees' | 'unknown'; source: { label: string; url: string }; readAt: string | null }
const usd = (v: number) => `${v.toLocaleString('en-US', { maximumFractionDigits: 0 })} USDS`;
/** Values read by hand on 30 December 2026. They are used, with that date, until the daily reader has its own copy. */
export const DOC_BASELINE: Partial<Record<WatchedId, PageFacts & { readAt: string }>> = {
  contracts: { textHash: '', ceiling: 100_000_000, step: 15_000_000, readAt: '2026-12-30' },
  venues: { textHash: '', hasTestFacility: false, readAt: '2026-12-30' },
  spells: { textHash: '', novemberPending: true, hasDecemberSpell: false, readAt: '2026-12-30' },
};

export function compareDrift(pages: Partial<Record<WatchedId, PageFacts & { readAt: string }>>, chain: FoundryState | null): DriftRow[] {
  const p = { ...DOC_BASELINE, ...pages }, src = (id: WatchedId) => { const w = WATCHED.find((x) => x.id === id)!; return { label: w.label, url: w.url.replace(/\.md$/, '') }; };
  const row = (id: string, topic: string, from: WatchedId, documented: string | null, observed: string | null, same: boolean | null): DriftRow =>
    ({ id, topic, documented: documented ?? 'Not found on the page', observed: observed ?? 'Not available yet', status: same === null || documented === null || observed === null ? 'unknown' : same ? 'agrees' : 'differs', source: src(from), readAt: p[from]?.readAt ?? null });
  const c = p.contracts, facility = chain?.places.find((x) => x.id === 'test-facility')?.usd, baseVault = chain?.places.find((x) => x.id === 'base-vault')?.usd;
  return [
    row('ceiling', 'Foundry debt ceiling', 'contracts', c?.ceiling ? usd(c.ceiling) : null, chain ? usd(chain.maxLine) : null, chain && c?.ceiling ? Math.abs(chain.maxLine - c.ceiling) < 1 : null),
    row('step', 'Largest single raise of the ceiling', 'contracts', c?.step ? usd(c.step) : null, chain ? usd(chain.gap) : null, chain && c?.step ? Math.abs(chain.gap - c.step) < 1 : null),
    row('november', 'Status of the 19 November spell', 'spells', p.spells?.novemberPending === undefined ? null : p.spells.novemberPending ? 'Pending' : 'Not marked as pending', baseVault === undefined ? null : baseVault > 0 ? 'In effect: the Base vault holds Foundry funds' : 'No funds in the Base vault', baseVault === undefined || p.spells?.novemberPending === undefined ? null : p.spells.novemberPending !== baseVault > 0),
    row('december', '3 December spell (test facility)', 'spells', p.spells?.hasDecemberSpell === undefined ? null : p.spells.hasDecemberSpell ? 'Listed in the spell history' : 'Missing from the spell history', facility === undefined ? null : facility > 0 ? 'In effect: the facility it allows holds Foundry funds' : 'No visible effect', facility === undefined || p.spells?.hasDecemberSpell === undefined ? null : facility > 0 === p.spells.hasDecemberSpell),
    row('facility', 'Test NFAT Facility', 'venues', p.venues?.hasTestFacility === undefined ? null : p.venues.hasTestFacility ? 'Listed as an approved venue' : 'Not listed as an approved venue', facility === undefined ? null : facility > 0 ? `Holds ${usd(facility)} from Foundry` : 'Holds no Foundry funds', facility === undefined || p.venues?.hasTestFacility === undefined ? null : facility > 0 === p.venues.hasTestFacility),
  ];
}
