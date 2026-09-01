import { loadTransactionsFromDisk, parseCsv } from '@/lib/pipeline/parse';
import { normalize } from '@/lib/pipeline/normalize';
import { dedupe } from '@/lib/pipeline/dedupe';
import { classify } from '@/lib/pipeline/classify';
import type { NormalizedTransaction, RowError } from '@/lib/pipeline/types';
import { computeMonthly, computeTotals, computeCategoryTrends, duplicateSummary, findOutliers } from './metrics';
import type { MonthlyMetrics, Totals, CategoryTrend } from './metrics';
import { detectRecurring, type RecurringStream } from './recurring';
import { rankInsights, type Insight } from './insights';

/**
 * The whole computed object. One function, computed once at module load.
 * 338 rows — there is nothing here that needs a caching strategy.
 *
 * The pipeline sits behind this repository-shaped seam: swapping the CSV for Postgres
 * means replacing loadTransactionsFromDisk, and nothing in lib/finance/ changes.
 */
export interface FinancialModel {
  transactions: NormalizedTransaction[];
  monthly: MonthlyMetrics[];
  totals: Totals;
  categoryTrends: CategoryTrend[];
  recurring: RecurringStream[];
  insights: Insight[];
  duplicates: ReturnType<typeof duplicateSummary>;
  outliers: NormalizedTransaction[];
  errors: RowError[];
  /** Latest complete month — what the Overview defaults to. */
  latestCompleteMonth: string;
  maxDate: string;
}

export function buildModel(csv?: string): FinancialModel {
  const { transactions: raw, errors } = csv ? parseCsv(csv) : loadTransactionsFromDisk();
  const normalized = normalize(raw);
  const { rows: deduped } = dedupe(normalized);
  const transactions = classify(deduped);

  const monthly = computeMonthly(transactions);
  const totals = computeTotals(monthly);
  const categoryTrends = computeCategoryTrends(monthly);
  const recurring = detectRecurring(transactions);
  const insights = rankInsights({ transactions, monthly, recurring });

  const complete = monthly.filter((m) => !m.isPartial);

  return {
    transactions,
    monthly,
    totals,
    categoryTrends,
    recurring,
    insights,
    duplicates: duplicateSummary(transactions),
    outliers: findOutliers(transactions),
    errors,
    latestCompleteMonth: complete.length ? complete[complete.length - 1].month : monthly[0]?.month ?? '',
    maxDate: transactions.reduce((m, t) => (t.date > m ? t.date : m), ''),
  };
}

let cached: FinancialModel | null = null;

/** Single entry point for every screen and the ask endpoint. */
export function getFinancialModel(): FinancialModel {
  if (!cached) cached = buildModel();
  return cached;
}
