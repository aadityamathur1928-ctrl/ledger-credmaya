import { getFinancialModel } from '@/lib/finance/model';
import { MonthPicker } from '@/components/MonthPicker';
import { DuplicateCard } from '@/components/DuplicateCard';
import { CsvUpload } from '@/components/CsvUpload';
import { Sparkline } from '@/components/YearChart';
import { Bar, Card, Chip, Delta, SectionHeading } from '@/components/ui';
import { inr, monthLabel, percent } from '@/lib/format';
import type { NormalizedTransaction } from '@/lib/pipeline/types';

/** Categories that are spending rather than deployed savings. */
const NON_SPEND = new Set(['Investment']);

export default async function SpendingPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; category?: string }>;
}) {
  const { month: requested, category: openCategory } = await searchParams;
  const model = getFinancialModel();

  const months = model.monthly.map((m) => m.month);
  const selected = requested && months.includes(requested) ? requested : model.latestCompleteMonth;
  const m = model.monthly.find((x) => x.month === selected)!;
  const complete = model.monthly.filter((x) => !x.isPartial);

  const rows = Object.entries(m.byCategory)
    .filter(([c]) => !NON_SPEND.has(c))
    .map(([category, amount]) => {
      const trend = model.categoryTrends.find(
        (t) => t.category === category && t.month === selected,
      );
      const series = complete.map((x) => ({ month: x.month, value: x.byCategory[category] ?? 0 }));
      // "Rising" is measured against the trailing 3-month average — but a trailing average
      // only means something for a category that actually recurs. Cash is 4 ATM withdrawals
      // across the year, so most of its months are ₹0 and a single one would read as a surge.
      // Require the category to appear in at least two-thirds of months, and clear the same
      // ₹1,000 floor the MoM percentage uses.
      const monthsPresent = series.filter((s) => s.value > 0).length;
      const isRegular = monthsPresent >= Math.ceil(complete.length * 0.67);
      const rising = Boolean(
        isRegular && trend?.trailing3 && trend.trailing3 >= 1000 && amount > trend.trailing3 * 1.15,
      );
      return { category, amount, momPct: trend?.momPct ?? null, series, rising };
    })
    .sort((a, b) => b.amount - a.amount);

  const total = rows.reduce((s, r) => s + r.amount, 0);
  const max = rows[0]?.amount ?? 1;

  // Category → canonical merchant drill-down, for the selected month.
  const drill = openCategory
    ? merchantBreakdown(model.transactions, selected, openCategory)
    : null;

  return (
    <div className="space-y-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="eyebrow mb-2">Where it went</div>
          <div className="flex items-center gap-3">
            <h1 className="display text-[34px] font-semibold leading-none">
              {monthLabel(selected)}
            </h1>
            {m.isPartial && <Chip tone="notice">In progress</Chip>}
          </div>
        </div>
        <MonthPicker
          months={months}
          selected={selected}
          partialMonths={model.monthly.filter((x) => x.isPartial).map((x) => x.month)}
        />
      </div>

      <section>
        <SectionHeading
          title="Categories"
          sub="Month-on-month change is suppressed on any category under ₹1,000 — a percentage on a tiny base is noise."
          right={<span className="text-[15px] font-semibold num">{inr(total)}</span>}
        />
        <Card>
          {rows.map((r) => (
            <div key={r.category} className="border-b border-line last:border-b-0">
              <a
                href={`/spending?month=${selected}&category=${
                  openCategory === r.category ? '' : encodeURIComponent(r.category)
                }`}
                className="block px-4 py-3.5 transition-colors hover:bg-surface-sunk"
              >
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-[14px] font-medium">
                        {r.category}
                        {r.rising && (
                          <span className="ml-2 text-[11.5px] font-normal text-critical">
                            above its 3-month average
                          </span>
                        )}
                      </span>
                      <span className="text-[14px] num">{inr(r.amount)}</span>
                    </div>
                    <div className="mt-2 flex items-center gap-3">
                      <Bar fraction={r.amount / max} tone={r.rising ? 'accent' : 'muted'} />
                      <span className="w-14 shrink-0 text-right text-[12px] num text-ink-2">
                        {percent(r.amount / total, 0)}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    {/* For spending, up is bad. */}
                    <Delta value={r.momPct} goodDirection="down" className="w-12 text-right text-[12.5px]" />
                    <Sparkline data={r.series} tone={r.rising ? 'up' : 'flat'} />
                  </div>
                </div>
              </a>

              {openCategory === r.category && drill && (
                <div className="border-t border-line bg-surface-sunk px-4 py-3">
                  <div className="mb-2 text-[11.5px] font-medium uppercase tracking-wide text-ink-3">
                    By merchant — canonical names, so Uber&rsquo;s four spellings are one line
                  </div>
                  {drill.map((d) => (
                    <div
                      key={d.merchant}
                      className="flex items-baseline justify-between gap-3 py-1 text-[13px]"
                    >
                      <span>
                        {d.merchant}
                        <span className="ml-1.5 text-[12px] text-ink-3">
                          {d.count} txn{d.count === 1 ? '' : 's'}
                        </span>
                      </span>
                      <span className="num">{inr(d.amount)}</span>
                    </div>
                  ))}
                  {drill.length === 0 && (
                    <p className="text-[13px] text-ink-2">No transactions this month.</p>
                  )}
                </div>
              )}
            </div>
          ))}
        </Card>
        <p className="mt-2 px-1 text-[12.5px] leading-relaxed text-ink-2">
          Cash withdrawals sit in their own line. We do not guess what ₹20,000 of ATM cash was spent
          on — about 1.9% of the year&rsquo;s spending is deliberately invisible rather than
          falsely precise.
        </p>
      </section>

      <DuplicateCard
        rows={model.duplicates.rows.map((r) => ({
          transactionId: r.transactionId,
          duplicateOf: r.duplicateOf,
          date: r.date,
          merchant: r.canonicalMerchant,
          amount: r.amountInr,
          account: r.account,
        }))}
        total={model.duplicates.total}
      />

      <CsvUpload />
    </div>
  );
}

/** Canonical-merchant totals within one category and month. */
function merchantBreakdown(txns: NormalizedTransaction[], month: string, category: string) {
  const acc = new Map<string, { amount: number; count: number }>();
  for (const t of txns) {
    if (t.isDuplicate || t.month !== month || t.category !== category) continue;
    if (t.flowType !== 'SPEND' && t.flowType !== 'REFUND') continue;
    const prev = acc.get(t.canonicalMerchant) ?? { amount: 0, count: 0 };
    acc.set(t.canonicalMerchant, {
      amount: prev.amount + (t.flowType === 'REFUND' ? -t.amountInr : t.amountInr),
      count: prev.count + 1,
    });
  }
  return [...acc.entries()]
    .map(([merchant, v]) => ({ merchant, ...v }))
    .sort((a, b) => b.amount - a.amount);
}
