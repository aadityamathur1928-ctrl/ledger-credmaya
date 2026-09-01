import type { NormalizedTransaction } from '@/lib/pipeline/types';
import { daysBetween, addDays } from '@/lib/pipeline/normalize';
import { median, countable } from './metrics';

/**
 * Recurring expense detection. Fully deterministic — no LLM anywhere near this.
 *
 * Group by (canonicalMerchant, rounded amount bucket), then require:
 *   - at least 3 occurrences
 *   - median gap in [26,35] days (monthly) or [6,8] days (weekly)
 *   - coefficient of variation of the gaps < 0.25
 *
 * Then split by amount stability: CV of amount < 0.05 is Fixed, otherwise Variable.
 */

export type Cadence = 'monthly' | 'weekly';

export interface RecurringStream {
  merchant: string;
  category: string;
  cadence: Cadence;
  /** 'fixed' when the amount barely moves; 'variable' when it fluctuates. */
  stability: 'fixed' | 'variable';
  medianAmount: number;
  minAmount: number;
  maxAmount: number;
  occurrences: number;
  annualisedCost: number;
  firstSeen: string;
  lastSeen: string;
  nextExpected: string;
  /** Card bill payments are recurring but are an INTERNAL transfer, not a cost. */
  isInternalTransfer: boolean;
  /** Actual sum of every occurrence observed, as distinct from the annualised estimate. */
  observedTotal: number;
}

function cv(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  if (m === 0) return 0;
  const variance = xs.reduce((s, x) => s + (x - m) ** 2, 0) / xs.length;
  return Math.sqrt(variance) / m;
}

/** Buckets amounts so a ₹2,209 and a ₹3,769 electricity bill still group together. */
function amountBucket(amount: number): string {
  if (amount < 1000) return 'S';
  if (amount < 10000) return 'M';
  if (amount < 50000) return 'L';
  return 'XL';
}

const MIN_OCCURRENCES = 3;
/**
 * A *variable*-amount stream needs more evidence than a fixed one. Three purchases that
 * happen to fall ~30 days apart at three different prices (a Decathlon run in May, June
 * and July) satisfy the gap rule by coincidence; a real variable commitment like an
 * electricity bill keeps recurring. Requiring 4 occurrences removes the coincidences
 * without touching any of the genuine streams, all of which run the full 12 months.
 */
const MIN_OCCURRENCES_VARIABLE = 4;
const MONTHLY_GAP: [number, number] = [26, 35];
const WEEKLY_GAP: [number, number] = [6, 8];
const MAX_GAP_CV = 0.25;
const MAX_FIXED_AMOUNT_CV = 0.05;

export function detectRecurring(txns: NormalizedTransaction[]): RecurringStream[] {
  // Duplicates excluded: a duplicated charge must not fake an extra occurrence.
  const rows = countable(txns).filter(
    (t) => t.flowType === 'SPEND' || t.flowType === 'INVESTMENT' || t.flowType === 'INTERNAL',
  );

  const groups = new Map<string, NormalizedTransaction[]>();
  for (const t of rows) {
    const key = `${t.canonicalMerchant}|${amountBucket(t.amountInr)}`;
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }

  const streams: RecurringStream[] = [];

  for (const group of groups.values()) {
    if (group.length < MIN_OCCURRENCES) continue;

    const sorted = [...group].sort((a, b) => a.date.localeCompare(b.date));
    const gaps: number[] = [];
    for (let i = 1; i < sorted.length; i++) {
      gaps.push(daysBetween(sorted[i - 1].date, sorted[i].date));
    }
    if (gaps.length === 0) continue;

    const medGap = median(gaps);
    const gapCv = cv(gaps);
    if (gapCv >= MAX_GAP_CV) continue;

    let cadence: Cadence | null = null;
    if (medGap >= MONTHLY_GAP[0] && medGap <= MONTHLY_GAP[1]) cadence = 'monthly';
    else if (medGap >= WEEKLY_GAP[0] && medGap <= WEEKLY_GAP[1]) cadence = 'weekly';
    if (!cadence) continue;

    const amounts = sorted.map((t) => t.amountInr);
    const medAmount = median(amounts);
    const stability = cv(amounts) < MAX_FIXED_AMOUNT_CV ? 'fixed' : 'variable';
    if (stability === 'variable' && sorted.length < MIN_OCCURRENCES_VARIABLE) continue;

    const periodsPerYear = cadence === 'monthly' ? 12 : 52;
    const last = sorted[sorted.length - 1];

    streams.push({
      merchant: last.canonicalMerchant,
      category: last.category,
      cadence,
      stability,
      medianAmount: medAmount,
      minAmount: Math.min(...amounts),
      maxAmount: Math.max(...amounts),
      occurrences: sorted.length,
      annualisedCost: medAmount * periodsPerYear,
      firstSeen: sorted[0].date,
      lastSeen: last.date,
      nextExpected: addDays(last.date, Math.round(medGap)),
      isInternalTransfer: last.flowType === 'INTERNAL',
      observedTotal: amounts.reduce((s, a) => s + a, 0),
    });
  }

  return streams.sort((a, b) => b.annualisedCost - a.annualisedCost);
}

/** Fixed monthly commitments, excluding internal transfers. Investment included: it is committed money. */
export function fixedMonthlyCommitment(streams: RecurringStream[]): number {
  return streams
    .filter((s) => !s.isInternalTransfer && s.stability === 'fixed' && s.cadence === 'monthly')
    .reduce((sum, s) => sum + s.medianAmount, 0);
}
