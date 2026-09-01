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

  const medianExp = model.totals.medianExpenditure;
  const vsTypical = medianExp > 0 ? (m.expenditure - medianExp) / medianExp : null;

  return (
    <div className="space-y-12">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="eyebrow mb-2">Your briefing</div>
          <div className="flex items-center gap-3">
            <h1 className="display text-[34px] font-semibold leading-none">
              {monthLabel(selected)}
            </h1>
            {m.isPartial && <Chip tone="notice">In progress — excluded from averages</Chip>}
          </div>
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
          eyebrow="Ranked by rupees at stake × confidence × how easily you can act"
          title="The two things worth changing"
        />
        <div className="grid items-stretch gap-4 lg:grid-cols-2">
          {first && <InsightCard insight={first} rank={1} />}
          {second && <InsightCard insight={second} rank={2} />}
        </div>
        <div className="mt-3">
          <InsightRunnersUp insights={rest} />
        </div>
      </section>

      {/* The glance band: one lead figure, then supporting ones, all on a shared baseline. */}
      <section>
        <SectionHeading
          title="This month at a glance"
          right={
            !m.isPartial && vsTypical !== null ? (
              <span className="text-[12.5px] text-ink-2">
                Typical month: <span className="num">{inr(medianExp)}</span> spent
              </span>
            ) : undefined
          }
        />
        <Card className="overflow-hidden">
          <div className="grid gap-x-8 gap-y-8 p-6 sm:grid-cols-2 lg:grid-cols-[1.3fr_1fr_1fr_1fr_auto] lg:gap-x-6">
            <Figure
              label="Spent"
              size="lg"
              value={inr(m.expenditure)}
              hint={
                <>
                  {vsTypical !== null && !m.isPartial && (
                    <span
                      className={
                        vsTypical > 0.02 ? 'font-medium text-critical' : 'font-medium text-ink-2'
                      }
                    >
                      {vsTypical > 0 ? '↑' : '↓'} {Math.abs(vsTypical * 100).toFixed(0)}%
                      {' vs typical month'}
                    </span>
                  )}
                  {m.refunds > 0 && (
                    <span className="block">net of {inr(m.refunds)} refunded</span>
                  )}
                </>
              }
            />
            <Figure label="Income" value={inr(m.income)} hint="Flat all year" />
            <Figure
              label="Invested"
              value={inr(m.investments)}
              hint="SIP — savings deployed, not spending"
            />
            <Figure
              label="Surplus"
              value={inr(m.surplus)}
              tone={m.surplus < 0 ? 'critical' : 'default'}
              hint={<><span className="num">{inr(m.unallocated)}</span> of it unallocated</>}
            />
            <div className="border-line sm:col-span-2 lg:col-span-1 lg:border-l lg:pl-6">
              <Ring value={m.savingsRate} label="of income kept" />
            </div>
          </div>
        </Card>
      </section>

      {/* The year */}
      <section>
        <SectionHeading
          title="The year"
          sub="Income against what you actually spent, with surplus overlaid. Investments and internal transfers are excluded from spending."
        />
        <Card className="p-5 pt-4">
          <YearChart data={chartData} />
          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line pt-4 text-[12px] text-ink-2">
            <Legend swatch="var(--line-2)" label="Income" />
            <Legend swatch="var(--accent)" label="Spent" />
            <Legend swatch="var(--ink-2)" label="Surplus" line />
            <Legend swatch="var(--critical)" label="Broken by an outlier purchase" />
          </div>
        </Card>
        {model.outliers.length > 0 && (
          <p className="mt-3 max-w-[76ch] text-[13px] leading-relaxed text-ink-2">
            <span className="font-medium text-ink">
              {monthLabel(model.outliers[0].month)} breaks the pattern.
            </span>{' '}
            A single <span className="num">{inr(model.outliers[0].amountInr)}</span>{' '}
            {model.outliers[0].canonicalMerchant} purchase pushed that month to a{' '}
            <span className="num">
              {percent(model.monthly.find((x) => x.month === model.outliers[0].month)!.savingsRate)}
            </span>{' '}
            savings rate. It is shown, not smoothed away — and every &ldquo;typical
            month&rdquo; figure in this app uses a median, so it cannot distort them.
          </p>
        )}
      </section>

      {/* Ask */}
      <section>
        <SectionHeading
          title="Ask your money"
          sub="The model turns your question into a query and the result into a sentence. Every rupee is computed locally."
        />
        <AskBar />
      </section>
    </div>
  );
}

function Legend({ swatch, label, line }: { swatch: string; label: string; line?: boolean }) {
  return (
    <span className="flex items-center gap-1.5">
      <span
        aria-hidden
        className={line ? 'h-0.5 w-3.5 rounded-full' : 'h-2.5 w-2.5 rounded-[3px]'}
        style={{ background: swatch }}
      />
      {label}
    </span>
  );
}
