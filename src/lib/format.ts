export const full = (v: number, digits = 0) => v.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits });
export function compact(v: number): string {
  const a = Math.abs(v), s = v < 0 ? '−' : '';
  if (a >= 1e9) return `${s}${(a / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${s}${(a / 1e6).toFixed(2)}M`;
  if (a >= 1e4) return `${s}${(a / 1e3).toFixed(1)}K`;
  return `${s}${full(a, a < 100 && a % 1 ? 2 : 0)}`;
}
export const usd = (v: number) => (v < 0 ? `−$${compact(-v)}` : `$${compact(v)}`);
export const pct = (v: number, d = 2) => `${(v * 100).toFixed(d)}%`;
const D = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const DS = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const T = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
const at = (d: string | number) => new Date(typeof d === 'number' ? d * 1000 : d.length === 10 ? `${d}T00:00:00Z` : d);
export const date = (d: string | number) => D.format(at(d));
export const dateShort = (d: string | number) => DS.format(at(d));
export const time = (d: string | number) => `${T.format(at(d))} UTC`;
export const shortHex = (h: string) => `${h.slice(0, 6)}…${h.slice(-4)}`;
