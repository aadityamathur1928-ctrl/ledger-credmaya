import { getFinancialModel } from '@/lib/finance/model';
import { fixedMonthlyCommitment } from '@/lib/finance/recurring';
import { Card, Chip, SectionHeading } from '@/components/ui';
import { inr, dateLabel, percent } from '@/lib/format';

export default function CommitmentsPage() {
  const model = getFinancialModel();
  const streams = model.recurring;

  const costs = streams.filter((s) => !s.isInternalTransfer);
  const fixed = costs.filter((s) => s.stability === 'fixed');
  const variable = costs.filter((s) => s.stability === 'variable');
  const internal = streams.filter((s) => s.isInternalTransfer);

  const fixedTotal = fixedMonthlyCommitment(streams);
  const medianIncome = model.totals.income / Math.max(1, model.totals.monthCount);
  const annualTotal = costs.reduce((s, x) => s + x.annualisedCost, 0);

  return (
    <div className="space-y-14">
      <div>
        <div className="eyebrow mb-3">Recurring money</div>
        <h1 className="display text-[clamp(38px,5vw,60px)]">Commitments</h1>
        <p className="mt-3 max-w-[70ch] text-[14px] leading-relaxed text-ink-2">
          Detected by rule, not by category label: a stream counts as recurring when it repeats at
          least three times on a stable cadence.
        </p>
      </div>

      <section>
        <SectionHeading title="Fixed every" accentWord="month" />
        <Card className="p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-line pb-4">
            <span className="num text-[46px] font-bold leading-none text-accent">
              {inr(fixedTotal)}
            </span>
            <span className="text-[13.5px] text-ink-2">
              {percent(fixedTotal / medianIncome)} of your monthly income, committed before you
              decide anything
            </span>
          </div>
          <div className="mt-1">
            {fixed.map((s) => (
              <div
                key={s.merchant}
                className="flex items-baseline justify-between gap-3 border-b border-line py-2.5 text-[13.5px] last:border-b-0"
              >
                <div>
                  <span className="font-medium">{s.merchant}</span>
                  <span className="ml-2 text-[12.5px] text-ink-3">{s.category}</span>
                </div>
                <div className="flex items-baseline gap-5 text-right">
                  <span className="w-24 num">{inr(s.medianAmount)}</span>
                  <span className="w-24 text-[12.5px] num text-ink-2">
                    {inr(s.annualisedCost)}/yr
                  </span>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </section>

      <section>
        <SectionHeading
          title="Recurring but" accentWord="variable"
          sub="Same cadence, different amount each time — so a range is more honest than an average."
        />
        <Card>
          {variable.map((s) => (
            <div
              key={s.merchant}
              className="flex flex-wrap items-baseline justify-between gap-x-5 gap-y-1 border-b border-line px-4 py-3 text-[13.5px] last:border-b-0"
            >
              <div className="min-w-0 flex-1">
                <span className="font-medium">{s.merchant}</span>
                <span className="ml-2 text-[12.5px] text-ink-3">
                  {s.category} · {s.occurrences} charges · next around {dateLabel(s.nextExpected)}
                </span>
              </div>
              <span className="text-[12.5px] num text-ink-2">
                {inr(s.minAmount)}–{inr(s.maxAmount)}
              </span>
              <span className="w-24 text-right num">{inr(s.medianAmount)}</span>
            </div>
          ))}
        </Card>
      </section>

      <section>
        <SectionHeading title="All recurring" accentWord="streams" />
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-[13px]">
            <thead>
              <tr className="border-b border-line text-left text-[11.5px] uppercase tracking-wide text-ink-3">
                <th className="px-4 py-2.5 font-medium">Merchant</th>
                <th className="px-4 py-2.5 font-medium">Cadence</th>
                <th className="px-4 py-2.5 text-right font-medium">Median</th>
                <th className="px-4 py-2.5 text-right font-medium">Annualised</th>
                <th className="px-4 py-2.5 font-medium">First seen</th>
                <th className="px-4 py-2.5 font-medium">Next expected</th>
              </tr>
            </thead>
            <tbody>
              {streams.map((s) => (
                <tr key={s.merchant} className="border-b border-line last:border-b-0">
                  <td className="px-4 py-2.5">
                    <span className="font-medium">{s.merchant}</span>
                    {s.isInternalTransfer && (
                      <span className="ml-2">
                        <Chip>internal transfer</Chip>
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-ink-2">
                    {s.cadence} · {s.stability}
                  </td>
                  <td className="px-4 py-2.5 text-right num-mono">{inr(s.medianAmount)}</td>
                  <td className="px-4 py-2.5 text-right num-mono">
                    {s.isInternalTransfer ? (
                      <span className="text-ink-3">not a cost</span>
                    ) : (
                      inr(s.annualisedCost)
                    )}
                  </td>
                  <td className="px-4 py-2.5 num-mono text-ink-2">{dateLabel(s.firstSeen)}</td>
                  <td className="px-4 py-2.5 num-mono text-ink-2">{dateLabel(s.nextExpected)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <p className="mt-2 px-1 text-[12.5px] text-ink-2">
          Real recurring costs total {inr(annualTotal)} a year.
        </p>
      </section>

      {internal.map((s) => (
        <section key={s.merchant}>
          <SectionHeading title="Not a cost:" accentWord="the card bill" />
          <Card className="p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <span className="text-[15px] font-medium">{s.merchant}</span>
              <span className="text-[15px] num">
                {inr(s.minAmount)}–{inr(s.maxAmount)} monthly
              </span>
            </div>
            <p className="mt-3 text-[13.5px] leading-relaxed text-ink-2">
              {s.occurrences} payments from your savings account to your credit card. This is money
              moving between two accounts you own, so it is classified as an internal transfer and
              excluded from spending entirely. Counting it as expenditure would double-count every
              purchase already recorded on the card — inflating the year by {inr(s.observedTotal)}.
              The same rule applies to the four
              self-transfer legs, which net to zero.
            </p>
          </Card>
        </section>
      ))}
    </div>
  );
}
