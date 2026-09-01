import type { NormalizedTransaction } from '@/lib/pipeline/types';

/**
 * Monthly aggregates. Pure: no React, no Next, no SDK, no I/O.
 * Takes NormalizedTransaction[], returns plain objects.
 */

export interface MonthlyMetrics {
  month: string; // 'YYYY-MM'
  income: number;
  grossSpend: number;
  refunds: number;
  /** grossSpend - refunds */
  expenditure: number;
  investments: number;
  /** income - expenditure */
  surplus: number;
  /** surplus / income, null when income = 0 (rendered as '—', never NaN) */
  savingsRate: number | null;
  /** surplus - investments: the money that just sits there */
  unallocated: number;
  byCategory: Record<string, number>;
  /** True when the month extends beyond the dataset's last date. */
  isPartial: boolean;
  transactionCount: number;
}

export function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export function mean(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}

export function percentile(xs: number[], p: number): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const idx = Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1));
  return s[idx];
}

/** Last calendar day of a 'YYYY-MM' bucket, as 'YYYY-MM-DD'. */
export function lastDayOfMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m, 0)); // day 0 of next month = last day of this one
  return d.toISOString().slice(0, 10);
}

/** Rows that count toward any aggregate: duplicates are always excluded. */
export function countable(txns: NormalizedTransaction[]): NormalizedTransaction[] {
  return txns.filter((t) => !t.isDuplicate);
}

/**
 * Per-calendar-month metrics for every month present in the data.
 *
 * A month is `isPartial` when its last calendar day is after the dataset's max date —
 * 2026-09 has one transaction and must never enter an average, a trend, or an insight.
 */
export function computeMonthly(txns: NormalizedTransaction[]): MonthlyMetrics[] {
  const rows = countable(txns);
  if (rows.length === 0) return [];

  const maxDate = rows.reduce((m, t) => (t.date > m ? t.date : m), rows[0].date);
  const months = [...new Set(rows.map((t) => t.month))].sort();

  return months.map((month) => {
    const inMonth = rows.filter((t) => t.month === month);

    const sum = (f: (t: NormalizedTransaction) => boolean) =>
      inMonth.filter(f).reduce((s, t) => s + t.amountInr, 0);

    const income = sum((t) => t.flowType === 'INCOME');
    const grossSpend = sum((t) => t.flowType === 'SPEND');
    const refunds = sum((t) => t.flowType === 'REFUND');
    const investments = sum((t) => t.flowType === 'INVESTMENT');

    const expenditure = grossSpend - refunds;
    const surplus = income - expenditure;

    // Category totals are gross spend; refunds are netted at the month level (see below).
    const byCategory: Record<string, number> = {};
    for (const t of inMonth) {
      if (t.flowType === 'SPEND' || t.flowType === 'INVESTMENT') {
        byCategory[t.category] = (byCategory[t.category] ?? 0) + t.amountInr;
      }
    }

    return {
      month,
      income,
      grossSpend,
      refunds,
      expenditure,
      investments,
      surplus,
      savingsRate: income === 0 ? null : surplus / income,
      unallocated: surplus - investments,
      byCategory,
      isPartial: lastDayOfMonth(month) > maxDate,
      transactionCount: inMonth.length,
    };
  });
}

/**
 * Refunds net against `expenditure` at the MONTH level (§5.2), which is what the
 * savings rate is computed from. Category totals are reported gross, so a category
 * line reads as "what you bought in this category" rather than a net-of-returns figure
 * that silently disagrees with the transaction list beneath it. The refunds are shown
 * as their own line, so both numbers are visible and neither is hidden.
 */

/** Complete months only — the basis for every "typical", trend and insight statement. */
export function completeMonths(monthly: MonthlyMetrics[]): MonthlyMetrics[] {
  return monthly.filter((m) => !m.isPartial);
}

export interface Totals {
  income: number;
  expenditure: number;
  investments: number;
  surplus: number;
  /** Blended: total surplus / total income, not the mean of monthly rates. */
  savingsRate: number | null;
  monthCount: number;
  medianExpenditure: number;
  meanExpenditure: number;
  byCategory: Record<string, number>;
}

export function computeTotals(monthly: MonthlyMetrics[]): Totals {
  const ms = completeMonths(monthly);
  const income = ms.reduce((s, m) => s + m.income, 0);
  const expenditure = ms.reduce((s, m) => s + m.expenditure, 0);
  const investments = ms.reduce((s, m) => s + m.investments, 0);
  const surplus = income - expenditure;

  const byCategory: Record<string, number> = {};
  for (const m of ms) {
    for (const [c, v] of Object.entries(m.byCategory)) {
      byCategory[c] = (byCategory[c] ?? 0) + v;
    }
  }

  return {
    income,
    expenditure,
    investments,
    surplus,
    savingsRate: income === 0 ? null : surplus / income,
    monthCount: ms.length,
    medianExpenditure: median(ms.map((m) => m.expenditure)),
    meanExpenditure: mean(ms.map((m) => m.expenditure)),
    byCategory,
  };
}

export interface CategoryTrend {
  category: string;
  month: string;
  amount: number;
  previous: number | null;
  /** null when the base is under ₹1,000 — a MoM % on a tiny base is noise. */
  momPct: number | null;
  /** 3-month trailing average, to damp single-month spikes. */
  trailing3: number | null;
}

const MIN_BASE_FOR_PCT = 1000;

/** Per-category month-over-month series, complete months only. */
export function computeCategoryTrends(monthly: MonthlyMetrics[]): CategoryTrend[] {
  const ms = completeMonths(monthly);
  const categories = [...new Set(ms.flatMap((m) => Object.keys(m.byCategory)))].sort();
  const out: CategoryTrend[] = [];

  for (const category of categories) {
    ms.forEach((m, i) => {
      const amount = m.byCategory[category] ?? 0;
      const previous = i > 0 ? (ms[i - 1].byCategory[category] ?? 0) : null;
      const window = ms.slice(Math.max(0, i - 2), i + 1).map((x) => x.byCategory[category] ?? 0);
      out.push({
        category,
        month: m.month,
        amount,
        previous,
        momPct:
          previous !== null && previous >= MIN_BASE_FOR_PCT ? (amount - previous) / previous : null,
        trailing3: window.length === 3 ? mean(window) : null,
      });
    });
  }
  return out;
}

export interface DuplicateGroup {
  duplicate: NormalizedTransaction;
  originalId: string;
}

export function duplicateSummary(txns: NormalizedTransaction[]) {
  const dups = txns.filter((t) => t.isDuplicate);
  return {
    count: dups.length,
    total: dups.reduce((s, t) => s + t.amountInr, 0),
    rows: dups,
  };
}

/** A single transaction more than 3x the 95th percentile of its category. */
export function findOutliers(txns: NormalizedTransaction[]): NormalizedTransaction[] {
  const rows = countable(txns).filter((t) => t.flowType === 'SPEND');
  const byCat = new Map<string, number[]>();
  for (const t of rows) {
    byCat.set(t.category, [...(byCat.get(t.category) ?? []), t.amountInr]);
  }
  return rows.filter((t) => {
    const p95 = percentile(byCat.get(t.category) ?? [], 95);
    return p95 > 0 && t.amountInr > 3 * p95;
  });
}
