import type { NormalizedTransaction } from '@/lib/pipeline/types';
import type { QueryPlan } from '@/lib/ai/schema';
import type { FinancialModel } from './model';
import { completeMonths, mean, median } from './metrics';

/**
 * Deterministic execution of a validated QueryPlan.
 *
 * 100% of the arithmetic in the AI feature happens here, in TypeScript.
 * The model never computes a number and never sees a transaction row.
 *
 * Pure: takes the model and a plan, returns a plain result object.
 */

export interface QueryResult {
  /** Headline number the answer is about. null when the metric is undefined (e.g. no income). */
  value: number | null;
  /** 'inr' | 'percent' | 'count' — tells the renderer how to format `value`. */
  unit: 'inr' | 'percent' | 'count';
  /** Optional breakdown when groupBy is not 'none'. */
  groups: { key: string; value: number }[];
  /** Present when the plan carried a compareTo window. */
  comparison?: { value: number; delta: number; deltaPct: number | null };
  /** The rows the number was computed from, so the user can falsify the answer in one click. */
  matched: NormalizedTransaction[];
  /** How many rows matched before the display limit. */
  matchedCount: number;
  /** Human-readable restatement of what was actually computed. */
  explanation: string;
}

interface Window {
  dateFrom?: string;
  dateTo?: string;
}

/** Applies the whitelisted filters. Every field access is explicit — no dynamic keys. */
function applyFilters(
  txns: NormalizedTransaction[],
  plan: QueryPlan,
  window: Window,
): NormalizedTransaction[] {
  const f = plan.filters;
  return txns.filter((t) => {
    if (t.isDuplicate) return false; // duplicates never enter an answer
    if (window.dateFrom && t.date < window.dateFrom) return false;
    if (window.dateTo && t.date > window.dateTo) return false;
    if (f.categories?.length && !f.categories.includes(t.category)) return false;
    if (f.merchants?.length) {
      const wanted = f.merchants.map((m) => m.toLowerCase());
      if (!wanted.includes(t.canonicalMerchant.toLowerCase())) return false;
    }
    if (f.accounts?.length && !f.accounts.includes(t.account)) return false;
    if (f.minAmount !== undefined && t.amountInr < f.minAmount) return false;
    return true;
  });
}

/** Which flow types a metric is allowed to see. This is what stops double counting. */
function relevantRows(rows: NormalizedTransaction[], metric: QueryPlan['metric']) {
  switch (metric) {
    case 'income':
      return rows.filter((t) => t.flowType === 'INCOME');
    case 'spend':
    case 'average':
    case 'count':
      // INTERNAL is excluded on purpose: card bill payments are not spending.
      return rows.filter((t) => t.flowType === 'SPEND' || t.flowType === 'REFUND');
    default:
      return rows;
  }
}

function sumSpend(rows: NormalizedTransaction[]): number {
  return rows.reduce(
    (s, t) => s + (t.flowType === 'REFUND' ? -t.amountInr : t.flowType === 'SPEND' ? t.amountInr : 0),
    0,
  );
}

/** Computes the plan's metric over a window, using precomputed monthly aggregates where they apply. */
function computeMetric(
  model: FinancialModel,
  plan: QueryPlan,
  window: Window,
): { value: number | null; unit: QueryResult['unit']; rows: NormalizedTransaction[] } {
  const rows = relevantRows(applyFilters(model.transactions, plan, window), plan.metric);

  switch (plan.metric) {
    case 'spend':
      return { value: sumSpend(rows), unit: 'inr', rows };

    case 'income':
      return { value: rows.reduce((s, t) => s + t.amountInr, 0), unit: 'inr', rows };

    case 'count':
      return { value: rows.length, unit: 'count', rows };

    case 'average': {
      // Average per month over the complete months the window touches.
      const months = new Set(rows.map((t) => t.month));
      const n = Math.max(1, months.size);
      return { value: sumSpend(rows) / n, unit: 'inr', rows };
    }

    case 'surplus':
    case 'savingsRate': {
      // These are month-level aggregates, so they read from the monthly table, not raw rows.
      const ms = completeMonths(model.monthly).filter(
        (m) =>
          (!window.dateFrom || m.month >= window.dateFrom.slice(0, 7)) &&
          (!window.dateTo || m.month <= window.dateTo.slice(0, 7)),
      );
      if (ms.length === 0) return { value: null, unit: plan.metric === 'surplus' ? 'inr' : 'percent', rows };
      const income = ms.reduce((s, m) => s + m.income, 0);
      const surplus = ms.reduce((s, m) => s + m.surplus, 0);
      if (plan.metric === 'surplus') return { value: surplus, unit: 'inr', rows };
      return { value: income === 0 ? null : surplus / income, unit: 'percent', rows };
    }
  }
}

/** Grouped breakdown. Only the four whitelisted group keys are reachable. */
function groupRows(rows: NormalizedTransaction[], plan: QueryPlan): { key: string; value: number }[] {
  if (plan.groupBy === 'none') return [];

  const keyOf = (t: NormalizedTransaction): string => {
    switch (plan.groupBy) {
      case 'month': return t.month;
      case 'category': return t.category;
      case 'merchant': return t.canonicalMerchant;
      case 'account': return t.account;
      default: return '';
    }
  };

  const acc = new Map<string, number>();
  for (const t of rows) {
    const k = keyOf(t);
    const v = plan.metric === 'count' ? 1 : t.flowType === 'REFUND' ? -t.amountInr : t.amountInr;
    acc.set(k, (acc.get(k) ?? 0) + v);
  }

  const out = [...acc.entries()].map(([key, value]) => ({ key, value }));
  return plan.groupBy === 'month'
    ? out.sort((a, b) => a.key.localeCompare(b.key))
    : out.sort((a, b) => b.value - a.value);
}

const LABEL: Record<QueryPlan['metric'], string> = {
  spend: 'spending',
  income: 'income',
  surplus: 'surplus',
  savingsRate: 'savings rate',
  count: 'transaction count',
  average: 'average monthly spending',
};

export function executeQuery(model: FinancialModel, plan: QueryPlan): QueryResult {
  const window: Window = { dateFrom: plan.filters.dateFrom, dateTo: plan.filters.dateTo };
  const { value, unit, rows } = computeMetric(model, plan, window);

  let comparison: QueryResult['comparison'];
  if (plan.compareTo) {
    const other = computeMetric(model, plan, plan.compareTo);
    if (value !== null && other.value !== null) {
      comparison = {
        value: other.value,
        delta: value - other.value,
        // Guard the same ₹1,000 floor the trends use: a % on a tiny base is noise.
        deltaPct: Math.abs(other.value) >= 1000 ? (value - other.value) / other.value : null,
      };
    }
  }

  const limit = plan.limit ?? 25;
  const sorted = [...rows].sort((a, b) => b.date.localeCompare(a.date));

  const parts: string[] = [`${LABEL[plan.metric]}`];
  if (plan.filters.categories?.length) parts.push(`in ${plan.filters.categories.join(', ')}`);
  if (plan.filters.merchants?.length) parts.push(`at ${plan.filters.merchants.join(', ')}`);
  if (window.dateFrom || window.dateTo) {
    parts.push(`from ${window.dateFrom ?? 'the start'} to ${window.dateTo ?? 'the end'}`);
  }
  parts.push(`over ${rows.length} transactions`);

  return {
    value,
    unit,
    groups: groupRows(rows, plan),
    comparison,
    matched: sorted.slice(0, limit),
    matchedCount: rows.length,
    explanation: parts.join(' '),
  };
}

/** The vocabulary the model is allowed to use. Built from the data, never hand-maintained. */
export function planVocabulary(model: FinancialModel) {
  const complete = completeMonths(model.monthly);
  return {
    categories: [...new Set(model.transactions.map((t) => t.category))].sort(),
    merchants: [...new Set(model.transactions.map((t) => t.canonicalMerchant))].sort(),
    accounts: [...new Set(model.transactions.map((t) => t.account))].sort(),
    months: complete.map((m) => m.month),
    minDate: complete.length ? `${complete[0].month}-01` : '',
    maxDate: model.maxDate,
  };
}

export { mean, median };
