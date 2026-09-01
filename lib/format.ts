/**
 * Formatting. Indian digit grouping is not a detail — ₹150,000 is wrong here.
 */

const INR = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

/** ₹1,50,000 — Indian grouping, never paise (the dataset is integer rupees). */
export function inr(n: number): string {
  return INR.format(Math.round(n));
}

/** Headline-only abbreviation: ₹1.5L, ₹18L. Never used in tables. */
export function inrShort(n: number): string {
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= 10_000_000) return `${sign}₹${(abs / 10_000_000).toFixed(abs >= 1e8 ? 0 : 2)}Cr`;
  if (abs >= 100_000) return `${sign}₹${(abs / 100_000).toFixed(abs >= 1_000_000 ? 1 : 2)}L`;
  if (abs >= 1_000) return `${sign}₹${(abs / 1_000).toFixed(0)}k`;
  return `${sign}₹${Math.round(abs)}`;
}

/** '—' for a null rate. Never NaN, never Infinity. */
export function percent(n: number | null, digits = 1): string {
  if (n === null || !Number.isFinite(n)) return '—';
  // A true minus sign, not a hyphen — it aligns with tabular figures.
  return `${n < 0 ? '−' : ''}${Math.abs(n * 100).toFixed(digits)}%`;
}

/** A delta always carries its direction: +18%, −4%. */
export function signedPercent(n: number | null, digits = 0): string {
  if (n === null || !Number.isFinite(n)) return '—';
  const sign = n > 0 ? '+' : n < 0 ? '−' : '';
  return `${sign}${Math.abs(n * 100).toFixed(digits)}%`;
}

export function signedInr(n: number): string {
  return `${n > 0 ? '+' : n < 0 ? '−' : ''}${inr(Math.abs(n))}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 'Aug 2026' */
export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

/** 'Aug' — for dense axes only. */
export function monthShort(month: string): string {
  return MONTHS[Number(month.split('-')[1]) - 1];
}

/** '9 Apr 2026' from 'YYYY-MM-DD', without constructing a Date. */
export function dateLabel(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

export function cn(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}
