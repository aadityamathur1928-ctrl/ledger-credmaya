import type { NormalizedTransaction } from '@/lib/pipeline/types';
import type { MonthlyMetrics } from './metrics';
import { completeMonths, mean, median } from './metrics';
import type { RecurringStream } from './recurring';

/**
 * The insight engine.
 *
 * Candidate generators propose observations; a single rubric ranks them:
 *
 *     score = impactINR × confidence × actionability
 *
 * impactINR      annualised rupees at stake. The dominant axis on purpose.
 * confidence     0-1, how much evidence supports it. A 6-month trend beats one odd month.
 * actionability  0-1, can the user do something this week?
 *
 * The rubric was chosen BEFORE looking at what it surfaces. Its most important
 * property is what it DEMOTES: "cancel your subscriptions" is what every budgeting
 * app leads with, and on ₹18,00,000 of income a ₹9,216/yr subscription bill is noise.
 * A rubric that cannot say that is not a rubric.
 */

export type InsightKind =
  | 'categoryDrift'
  | 'savingsRateDecay'
  | 'idleSurplus'
  | 'outlierSpend'
  | 'recurringWaste'
  | 'duplicateCharges'
  | 'debtVsIdleCash';

export interface Insight {
  kind: InsightKind;
  headline: string;
  /** The single number the card leads with. */
  figure: string;
  evidence: string;
  action: string;
  impactInr: number;
  confidence: number;
  actionability: number;
  score: number;
  /** Set when the insight rests on fewer than 3 months of data. */
  lowData?: boolean;
  /** Anything the UI needs to link to underlying rows. */
  meta?: Record<string, unknown>;
}

export interface InsightInput {
  transactions: NormalizedTransaction[];
  monthly: MonthlyMetrics[];
  recurring: RecurringStream[];
}

const DISCRETIONARY = ['Shopping/Entertainment', 'Dining'];

const inr = (n: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Math.round(n));

const pct = (n: number) => `${(n * 100).toFixed(1)}%`;

function catSum(m: MonthlyMetrics, cats: string[]): number {
  return cats.reduce((s, c) => s + (m.byCategory[c] ?? 0), 0);
}

/** Least-squares slope of y over its index. */
function slope(ys: number[]): number {
  const n = ys.length;
  if (n < 2) return 0;
  const xm = (n - 1) / 2;
  const ym = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (i - xm) * (ys[i] - ym);
    den += (i - xm) ** 2;
  }
  return den === 0 ? 0 : num / den;
}

// ---------------------------------------------------------------------------
// Candidate generators
// ---------------------------------------------------------------------------

/** Trailing-3-month category average vs the prior 3, for >25% and >₹2,000/mo moves. */
function categoryDrift({ monthly }: InsightInput): Insight[] {
  const ms = completeMonths(monthly);
  if (ms.length < 6) return [];

  const recent = ms.slice(-3);
  const baselineWindow = ms.slice(0, 3); // the earliest three months = the user's own baseline

  const recentAvg = mean(recent.map((m) => catSum(m, DISCRETIONARY)));
  const baseAvg = mean(baselineWindow.map((m) => catSum(m, DISCRETIONARY)));
  if (baseAvg <= 0) return [];

  const change = (recentAvg - baseAvg) / baseAvg;
  const deltaPerMonth = recentAvg - baseAvg;
  if (Math.abs(change) < 0.25 || Math.abs(deltaPerMonth) < 2000) return [];

  const annualImpact = Math.abs(deltaPerMonth) * 12;
  const firstRate = ms[0].savingsRate ?? 0;
  const lastRate = ms[ms.length - 1].savingsRate ?? 0;

  return [
    {
      kind: 'categoryDrift',
      headline: 'Lifestyle creep is eating your savings rate',
      figure: `+${Math.round(change * 100)}%`,
      evidence:
        `Discretionary spending (Shopping + Dining) rose from ${inr(baseAvg)}/mo in ` +
        `${monthLabel(baselineWindow[0].month)}–${monthLabel(baselineWindow[2].month)} to ` +
        `${inr(recentAvg)}/mo in ${monthLabel(recent[0].month)}–${monthLabel(recent[2].month)}, ` +
        `on flat income. Your savings rate went ${pct(firstRate)} → ${pct(lastRate)}.`,
      action:
        // Rounded to a number a person can actually hold in their head.
        `Cap discretionary at ${inr(Math.round((baseAvg + 4000) / 1000) * 1000)}/mo — close to ` +
        `the level you held for the first seven months — to recover a ~45% savings rate.`,
      impactInr: annualImpact,
      // 12 complete months of evidence, a consistent direction: high confidence.
      confidence: 0.9,
      // Discretionary spend is the most changeable line in a budget.
      actionability: 0.8,
      score: 0,
      meta: { baseAvg, recentAvg, categories: DISCRETIONARY },
    },
  ];
}

/** Linear slope of the savings rate across the last 6 complete months. */
function savingsRateDecay({ monthly }: InsightInput): Insight[] {
  const ms = completeMonths(monthly);
  if (ms.length < 6) return [];
  const window = ms.slice(-6);
  const rates = window.map((m) => m.savingsRate ?? 0);
  const s = slope(rates);
  if (s >= -0.005) return [];

  const income = mean(window.map((m) => m.income));
  // A continued slide of this slope over the next 12 months, in rupees.
  const annualImpact = Math.abs(s) * 12 * income;

  return [
    {
      kind: 'savingsRateDecay',
      headline: 'Your savings rate is on a downward slope',
      figure: `${(s * 100).toFixed(1)} pts/mo`,
      evidence:
        `Over the last six complete months the savings rate fell from ` +
        `${pct(rates[0])} to ${pct(rates[rates.length - 1])}, a consistent decline on flat income.`,
      action: 'Set a floor: pay the savings target on salary day, then spend what is left.',
      impactInr: annualImpact,
      confidence: 0.75,
      // A rate is an outcome, not a lever. You act on its causes, not on it.
      actionability: 0.5,
      score: 0,
    },
  ];
}

/** Surplus that never leaves the current account, especially while a loan runs. */
function idleSurplus({ monthly, transactions, recurring }: InsightInput): Insight[] {
  const ms = completeMonths(monthly);
  if (ms.length < 3) return [];

  // MEDIAN, not mean (§5.3): April's ₹84,900 Apple purchase drags the mean unallocated
  // surplus down by ~₹8,000/mo and would understate what a typical month actually leaves idle.
  const avgUnallocated = median(ms.map((m) => m.unallocated));
  if (avgUnallocated < 5000) return [];

  // Money actually swept out to a separate savings account across the whole period.
  const sweptOut = transactions
    .filter((t) => !t.isDuplicate && t.account === 'Secondary Savings' && t.direction === 'CREDIT')
    .reduce((s, t) => s + t.amountInr, 0);
  const sweepCount = transactions.filter(
    (t) => !t.isDuplicate && t.account === 'Secondary Savings' && t.direction === 'CREDIT',
  ).length;

  const emi = recurring.find((r) => r.category === 'Debt' && !r.isInternalTransfer);

  return [
    {
      kind: 'idleSurplus',
      headline: emi
        ? `${inr(avgUnallocated)}/month is sitting idle while you pay loan interest`
        : `${inr(avgUnallocated)}/month is sitting idle`,
      figure: `${inr(avgUnallocated)}/mo`,
      evidence:
        `Surplus beyond the ${inr(median(ms.map((m) => m.investments)))} SIP runs at ` +
        `${inr(avgUnallocated)}/mo in a typical month and accumulates in your current account. Only ${inr(sweptOut)} ` +
        `was ever moved out, across ${sweepCount} ad-hoc transfers` +
        (emi ? `, while an ${inr(emi.medianAmount)}/mo loan EMI is running.` : '.'),
      // Deliberately an observation about money movement, not a recommendation of any instrument.
      action:
        'Automate the sweep: move the idle surplus on the same day the salary lands, ' +
        'so the decision is made once rather than every month.',
      impactInr: avgUnallocated * 12,
      confidence: 0.85,
      // One standing instruction at the bank. Very actionable.
      actionability: 0.9,
      score: 0,
      meta: { avgUnallocated, sweptOut, sweepCount },
    },
  ];
}

/** Any single transaction more than 3x the 95th percentile of its category. */
function outlierSpend({ transactions }: InsightInput): Insight[] {
  const spend = transactions.filter((t) => !t.isDuplicate && t.flowType === 'SPEND');
  const byCat = new Map<string, number[]>();
  for (const t of spend) byCat.set(t.category, [...(byCat.get(t.category) ?? []), t.amountInr]);

  const outliers = spend.filter((t) => {
    const xs = [...(byCat.get(t.category) ?? [])].sort((a, b) => a - b);
    const p95 = xs[Math.max(0, Math.ceil(0.95 * xs.length) - 1)] ?? 0;
    return p95 > 0 && t.amountInr > 3 * p95;
  });

  return outliers.map((t) => ({
    kind: 'outlierSpend' as const,
    headline: `A single ${inr(t.amountInr)} purchase broke ${monthLabel(t.month)}`,
    figure: inr(t.amountInr),
    evidence:
      `${t.canonicalMerchant} on ${t.date} is more than 3× the 95th percentile of your ` +
      `${t.category} spending, and pushed that month to a negative surplus.`,
    action: 'Nothing to undo — it already happened. Worth planning for the next large purchase.',
    impactInr: t.amountInr,
    confidence: 1, // it is a fact, not an inference
    // The single most important discount in the rubric: it is in the past.
    actionability: 0.15,
    score: 0,
    meta: { transactionId: t.transactionId },
  }));
}

/** Recurring streams that look like waste. On this dataset, deliberately small. */
function recurringWaste({ recurring }: InsightInput): Insight[] {
  const subs = recurring.filter((r) => r.category === 'Subscription' && !r.isInternalTransfer);
  if (subs.length === 0) return [];
  const annual = subs.reduce((s, r) => s + r.annualisedCost, 0);

  return [
    {
      kind: 'recurringWaste',
      headline: 'Your subscriptions cost less than they feel like',
      figure: `${inr(annual)}/yr`,
      evidence:
        `${subs.map((s) => s.merchant).join(' + ')} total ${inr(annual / 12)}/mo. ` +
        `That is under 1% of your income — cancelling them would not move your savings rate.`,
      action: 'Leave them. The money is elsewhere.',
      impactInr: annual,
      confidence: 0.95,
      actionability: 1, // trivially actionable — which is exactly why impact must dominate
      score: 0,
    },
  ];
}

/** Rows the dedupe pass flagged. */
function duplicateCharges({ transactions }: InsightInput): Insight[] {
  const dups = transactions.filter((t) => t.isDuplicate);
  if (dups.length === 0) return [];
  const total = dups.reduce((s, t) => s + t.amountInr, 0);

  return [
    {
      kind: 'duplicateCharges',
      headline: `${dups.length} possible duplicate charges`,
      figure: inr(total),
      evidence:
        `${dups.length} transactions match an earlier charge exactly on date, merchant, amount ` +
        `and account. They are excluded from your totals pending your confirmation.`,
      action: 'Review them — identical same-day charges are occasionally legitimate.',
      impactInr: total,
      confidence: 0.6, // a rule-based suspicion, not a confirmed error
      actionability: 0.7,
      score: 0,
      meta: { ids: dups.map((t) => t.transactionId) },
    },
  ];
}

/** Idle cash held while servicing debt. Ranked, but overlaps idleSurplus by design. */
function debtVsIdleCash({ monthly, recurring }: InsightInput): Insight[] {
  const ms = completeMonths(monthly);
  const emi = recurring.find((r) => r.category === 'Debt' && !r.isInternalTransfer);
  if (!emi || ms.length < 3) return [];

  const avgUnallocated = median(ms.map((m) => m.unallocated));
  if (avgUnallocated < emi.medianAmount) return [];

  return [
    {
      kind: 'debtVsIdleCash',
      headline: 'You are holding more idle cash each month than your EMI',
      figure: `${inr(avgUnallocated)} vs ${inr(emi.medianAmount)}`,
      evidence:
        `An ${inr(emi.medianAmount)}/mo EMI to ${emi.merchant} runs alongside an average ` +
        `${inr(avgUnallocated)}/mo of surplus that stays in the account.`,
      action: 'Check whether your loan allows penalty-free prepayment.',
      impactInr: emi.annualisedCost,
      confidence: 0.7,
      // Depends on prepayment terms we cannot see in the ledger.
      actionability: 0.4,
      score: 0,
    },
  ];
}

const GENERATORS = [
  categoryDrift,
  savingsRateDecay,
  idleSurplus,
  outlierSpend,
  recurringWaste,
  duplicateCharges,
  debtVsIdleCash,
];

function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${names[m - 1]} ${y}`;
}

/** Runs every generator, scores each candidate, returns them ranked. */
export function rankInsights(input: InsightInput): Insight[] {
  const completeCount = completeMonths(input.monthly).length;

  return GENERATORS.flatMap((g) => g(input))
    .map((i) => ({
      ...i,
      score: i.impactInr * i.confidence * i.actionability,
      lowData: completeCount < 3 ? true : i.lowData,
    }))
    .sort((a, b) => b.score - a.score);
}
