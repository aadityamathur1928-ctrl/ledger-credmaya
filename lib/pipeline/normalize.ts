import type { RawTransaction, NormalizedTransaction, Category } from './types';
import merchantMap from '@/data/merchant-map.json';

/**
 * Deterministic merchant normalization.
 *
 * Rules run FIRST and resolve everything that is a formatting artefact:
 *   UBER / UBER BV / UBER*IND / Uber India  ->  Uber
 *
 * They cannot resolve world knowledge:
 *   Bundl Technologies -> Swiggy   (registered legal entity)
 *   GROFERS INDIA      -> Blinkit  (former company name)
 *
 * Those come from data/merchant-map.json, produced offline by scripts/build-merchant-map.ts
 * and committed to the repo. Zero runtime LLM cost, reviewable as a diff.
 */

const SUFFIXES = [
  ' PVT LTD',
  ' PRIVATE LIMITED',
  ' LIMITED',
  ' LTD',
  ' INDIA',
  ' BV',
  ' B.V.',
  '.COM',
  ' STORE',
];

/** Strip payment-processor noise: 'SWIGGY*ORDER' -> 'SWIGGY', 'UBER*IND' -> 'UBER'. */
function stripProcessorSuffix(s: string): string {
  return s.split('*')[0];
}

function titleCase(s: string): string {
  return s
    .toLowerCase()
    .split(/\s+/)
    .map((w) => (w.length ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');
}

/** Applies only formatting rules. Exported so tests can prove the rules do the bulk of the work. */
export function ruleBasedCanonical(merchant: string): string {
  let s = stripProcessorSuffix(merchant).trim().toUpperCase();
  // Repeatedly strip suffixes: 'ACME TECHNOLOGIES PVT LTD' needs two passes.
  let changed = true;
  while (changed) {
    changed = false;
    for (const suffix of SUFFIXES) {
      if (s.endsWith(suffix) && s.length > suffix.length) {
        s = s.slice(0, -suffix.length).trim();
        changed = true;
      }
    }
  }
  return titleCase(s.replace(/\s+/g, ' ').trim());
}

const LLM_MAP = merchantMap.mappings as Record<string, string>;

/**
 * Full canonicalization: rules, then the committed map for the residue.
 * The map is keyed on the RAW merchant string so it is auditable against the CSV.
 */
export function canonicalMerchant(merchant: string): string {
  const fromMap = LLM_MAP[merchant.trim()];
  if (fromMap) return fromMap;
  return ruleBasedCanonical(merchant);
}

/**
 * Calendar month bucket.
 * Deliberately string slicing, NOT `new Date(str)`: parsing '2025-09-01' as a Date
 * yields a UTC midnight that renders as Aug 31 in some timezones, silently moving
 * the 1st of the month into the previous month. Dates here are IST calendar dates.
 */
export function monthOf(date: string): string {
  return date.slice(0, 7);
}

/** Days between two 'YYYY-MM-DD' strings, computed in UTC so DST never shifts a gap. */
export function daysBetween(a: string, b: string): number {
  const toUtc = (d: string) => {
    const [y, m, day] = d.split('-').map(Number);
    return Date.UTC(y, m - 1, day);
  };
  return Math.round((toUtc(b) - toUtc(a)) / 86_400_000);
}

/** Adds n days to a 'YYYY-MM-DD' string, returning the same format. */
export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

/**
 * Counterparty redaction. `RAHUL MEHRA` is a landlord — a real person.
 * Personal names must never reach a model prompt or a shared log.
 */
const REDACTED: Record<string, string> = { 'RAHUL MEHRA': 'Landlord (Rent)' };

export function displayMerchant(canonical: string): string {
  return REDACTED[canonical.toUpperCase()] ?? canonical;
}

export type PartiallyNormalized = RawTransaction & {
  canonicalMerchant: string;
  month: string;
  signedAmount: number;
};

/** Normalization proper: canonical merchant, calendar month, signed amount. */
export function normalize(rows: RawTransaction[]): PartiallyNormalized[] {
  return rows.map((r) => ({
    ...r,
    canonicalMerchant: displayMerchant(canonicalMerchant(r.merchant)),
    month: monthOf(r.date),
    signedAmount: r.direction === 'CREDIT' ? r.amountInr : -r.amountInr,
  }));
}

export type { Category, NormalizedTransaction };
