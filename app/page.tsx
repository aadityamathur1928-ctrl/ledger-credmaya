import { getFinancialModel } from '@/lib/finance/model';
import { InsightCard, InsightRunnersUp } from '@/components/InsightCard';
import { AskBar } from '@/components/AskBar';
import { YearChart } from '@/components/YearChart';
import { MonthPicker } from '@/components/MonthPicker';
import { Card, Chip, Figure, SectionHeading } from '@/components/ui';
import { inr, monthLabel, percent } from '@/lib/format';

/**
 * Overview.
 *
 * The hero is the one number a person actually cares about — what they kept — and the
 * two observations follow immediately, because they are the point of the product.
 * Rendering only: every figure here was computed in lib/finance.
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
  const kept = Math.max(0, Math.min(1, m.savingsRate ?? 0));
  const negative = (m.savingsRate ?? 0) < 0;

  return (
    <div className="space-y-16">
      {/* Hero — what you kept */}
      <section>
        <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="eyebrow">Your briefing</span>
            {m.isPartial && <Chip tone="notice">In progress — excluded from averages</Chip>}
          </div>
          <MonthPicker
            months={months}
            selected={selected}
            partialMonths={model.monthly.filter((x) => x.isPartial).map((x) => x.month)}
          />
        </div>

        <div className="grid gap-10 lg:grid-cols-[1fr_auto] lg:items-end">
          <div>
            <div className="text-[14px] text-ink-2">
              In {monthLabel(selected)} you kept
            </div>
            <div
              className={
                negative
                  ? 'num mt-3 text-[68px] font-semibold leading-[0.9] text-critical'
                  : 'num glow-accent mt-3 text-[68px] font-semibold leading-[0.9]'
              }
            >
              {inr(m.surplus)}
            </div>
            <div className="mt-4 max-w-[46ch] text-[14px] leading-relaxed text-ink-2">
              {negative ? (
                <>
                  You spent more than you earned — the only month in the year that happened.
                </>
              ) : (
                <>
                  <span className="font-semibold text-ink">{percent(m.savingsRate)}</span> of what
                  you earned, with{' '}
                  <span className="num font-semibold text-ink">{inr(m.unallocated)}</span> of it
                  left unallocated.
                </>
              )}
            </div>

            {/* Income split into kept vs spent. One bar, no legend needed. */}
            <div className="mt-7 max-w-[420px]">
              <div className="flex h-2 overflow-hidden rounded-full bg-sunk">
                <div
                  className={negative ? 'bg-critical' : 'bg-accent'}
                  style={{
                    width: `${(negative ? 1 : kept) * 100}%`,
                    boxShadow: negative ? undefined : '0 0 20px var(--accent-glow)',
                  }}
                />
              </div>
              <div className="mt-2.5 flex justify-between text-[12px] text-ink-3">
                <span>kept {percent(m.savingsRate, 0)}</span>
                <span className="num">of {inr(m.income)} earned</span>
              </div>
            </div>
          </div>

          {/* Supporting figures */}
          <Card className="lg:w-[380px]">
            <div className="grid grid-cols-2 gap-x-6 gap-y-7 p-6">
              <Figure
                label="Spent"
                value={inr(m.expenditure)}
                hint={
                  vsTypical !== null && !m.isPartial ? (
                    <span className={vsTypical > 0.02 ? 'text-critical' : 'text-ink-3'}>
                      {vsTypical > 0 ? '↑' : '↓'} {Math.abs(vsTypical * 100).toFixed(0)}% vs
                      typical
                    </span>
                  ) : undefined
                }
              />
              <Figure label="Earned" value={inr(m.income)} hint="Flat all year" />
              <Figure label="Invested" value={inr(m.investments)} hint="SIP — not spending" />
              <Figure
                label="Unallocated"
                value={inr(m.unallocated)}
                hint="Sitting in your account"
              />
            </div>
          </Card>
        </div>
      </section>

      {/* The two observations */}
      <section>
        <SectionHeading
          eyebrow="Ranked by rupees at stake × confidence × how easily you can act"
          title="Two things worth changing"
        />
        <div className="grid items-stretch gap-5 lg:grid-cols-2">
          {first && <InsightCard insight={first} rank={1} />}
          {second && <InsightCard insight={second} rank={2} />}
        </div>
        <div className="mt-4">
          <InsightRunnersUp insights={rest} />
        </div>
      </section>

      {/* The year */}
      <section>
        <SectionHeading
          title="The year"
          sub="What you earned against what you actually spent. Investments and internal transfers are excluded from spending."
        />
        <Card className="p-6 pt-5">
          <YearChart data={chartData} />
          <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-line pt-5 text-[12px] text-ink-2">
            <Legend swatch="var(--line-2)" label="Earned" />
            <Legend swatch="var(--accent)" label="Spent" />
            <Legend swatch="var(--ink-2)" label="Kept" line />
            <Legend swatch="var(--critical)" label="Broken by an outlier purchase" />
          </div>
        </Card>
        {model.outliers.length > 0 && (
          <p className="mt-4 max-w-[78ch] text-[13px] leading-relaxed text-ink-2">
            <span className="font-semibold text-ink">
              {monthLabel(model.outliers[0].month)} breaks the pattern.
            </span>{' '}
            A single <span className="num text-ink">{inr(model.outliers[0].amountInr)}</span>{' '}
            {model.outliers[0].canonicalMerchant} purchase pushed that month to a{' '}
            <span className="num text-critical">
              {percent(model.monthly.find((x) => x.month === model.outliers[0].month)!.savingsRate)}
            </span>{' '}
            savings rate. It is shown, not smoothed away — and every &ldquo;typical month&rdquo;
            figure in this app uses a median, so it cannot distort them.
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
    <span className="flex items-center gap-2">
      <span
        aria-hidden
        className={line ? 'h-0.5 w-4 rounded-full' : 'h-2.5 w-2.5 rounded-[3px]'}
        style={{ background: swatch }}
      />
      {label}
    </span>
  );
}
