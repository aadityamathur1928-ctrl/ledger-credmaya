import { getFinancialModel } from '@/lib/finance/model';
import { InsightCard, InsightRunnersUp } from '@/components/InsightCard';
import { AskBar } from '@/components/AskBar';
import { YearChart } from '@/components/YearChart';
import { MonthPicker } from '@/components/MonthPicker';
import { Card, Chip, Figure, Ring, SectionHeading } from '@/components/ui';
import { inr, monthLabel, percent } from '@/lib/format';

/**
 * Overview. The two observations come first because they are the point of the app.
 * Rendering only — every number here was computed in lib/finance.
 */
export default async function OverviewPage({
  searchParams,
}: {
  // Next 16: searchParams is async.
  searchParams: Promise<{ month?: string }>;
}) {
  const { month: requested } = await searchParams;
  const model = getFinancialModel();

  const months = model.monthly.map((m) => m.month);
  const selected = requested && months.includes(requested) ? requested : model.latestCompleteMonth;
  const m = model.monthly.find((x) => x.month === selected)!;

  const [first, second, ...rest] = model.insights;

  const outlierMonths = new Set(model.outliers.map((o) => o.month));
  const chartData = model.monthly
    .filter((x) => !x.isPartial)
    .map((x) => ({
      month: x.month,
      income: x.income,
      expenditure: x.expenditure,
      surplus: x.surplus,
      isOutlierMonth: outlierMonths.has(x.month),
    }));

  // The comparison baseline for the glance figures: the median complete month.
  const medianExp = model.totals.medianExpenditure;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h1 className="text-[22px] font-semibold tracking-tight">{monthLabel(selected)}</h1>
          {m.isPartial && <Chip tone="warn">In progress — excluded from averages</Chip>}
        </div>
        <MonthPicker
          months={months}
          selected={selected}
          partialMonths={model.monthly.filter((x) => x.isPartial).map((x) => x.month)}
        />
      </div>

      {/* The two observations. Not a carousel, not a list of eight. */}
      <section>
        <SectionHeading
          title="The two things worth changing"
          sub="Ranked by rupees at stake × confidence × how easily you can act."
        />
        <div className="grid gap-3 lg:grid-cols-2">
          {first && <InsightCard insight={first} rank={1} />}
          {second && <InsightCard insight={second} rank={2} />}
        </div>
        <div className="mt-3">
          <InsightRunnersUp insights={rest} />
        </div>
      </section>

      <section>
        <SectionHeading
          title="This month at a glance"
          right={
            !m.isPartial && (
              <span className="text-[12.5px] text-ink-muted">
                Typical month: {inr(medianExp)} spent
              </span>
            )
          }
        />
        <Card className="p-5">
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-5 lg:items-center">
            <Figure label="Income" value={inr(m.income)} />
            <Figure
              label="Spent"
              value={inr(m.expenditure)}
              hint={
                m.refunds > 0 ? `net of ${inr(m.refunds)} refunded` : undefined
              }
            />
            {/* SIP is shown on its own line: it is savings deployed, not spending. */}
            <Figure label="Invested" value={inr(m.investments)} hint="SIP — not counted as spending" />
            <Figure
              label="Surplus"
              value={inr(m.surplus)}
              tone={m.surplus < 0 ? 'negative' : 'default'}
              hint={`${inr(m.unallocated)} unallocated`}
            />
            <div className="sm:col-span-2 lg:col-span-1">
              <Ring value={m.savingsRate} label="Savings rate" />
            </div>
          </div>
        </Card>
      </section>

      <section>
        <SectionHeading
          title="The year"
          sub="Income against what you actually spent, with surplus overlaid. Investments are excluded from spending."
        />
        <Card className="p-4 pt-3">
          <YearChart data={chartData} />
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-line px-1 pt-3 text-[12px] text-ink-muted">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-accent-soft" /> Income
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-accent" /> Spent
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-0.5 w-3 rounded bg-warn" /> Surplus
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-up" /> Month with an outlier purchase
            </span>
          </div>
        </Card>
        {model.outliers.length > 0 && (
          <p className="mt-2 px-1 text-[12.5px] leading-relaxed text-ink-muted">
            {monthLabel(model.outliers[0].month)} breaks the pattern: a single{' '}
            {inr(model.outliers[0].amountInr)} {model.outliers[0].canonicalMerchant} purchase pushed
            that month to a {percent(model.monthly.find((x) => x.month === model.outliers[0].month)!.savingsRate)}{' '}
            savings rate. It is shown, not smoothed away — but every &ldquo;typical month&rdquo;
            figure in this app uses a median so it cannot distort them.
          </p>
        )}
      </section>

      <section>
        <SectionHeading
          title="Ask your money"
          sub="Answered from your ledger. The model writes the sentence; the arithmetic is all local."
        />
        <AskBar />
      </section>
    </div>
  );
}
