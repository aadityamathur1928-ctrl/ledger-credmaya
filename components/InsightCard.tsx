import type { Insight } from '@/lib/finance/insights';
import { Card, Chip } from './ui';

/**
 * One of the two observations.
 *
 * The rank marker encodes where the rubric placed this — it is information, not
 * decoration. Rank 1 gets the accent; rank 2 does not, so the ordering is legible
 * at a glance rather than only in the number.
 */
export function InsightCard({ insight, rank }: { insight: Insight; rank: number }) {
  const lead = rank === 1;

  return (
    <Card glow={lead} className="flex flex-col">
      <div className="flex flex-1 flex-col p-7">
        <div className="flex items-center gap-2.5">
          <span
            className={
              lead
                ? 'grid h-6 w-6 place-items-center rounded-full bg-accent text-[12px] font-bold text-[color:var(--ground)]'
                : 'grid h-6 w-6 place-items-center rounded-full bg-raised text-[12px] font-bold text-ink-2 ring-1 ring-line-2'
            }
          >
            {rank}
          </span>
          <span className="eyebrow">
            {lead ? 'Highest impact' : 'Second'}
          </span>
          {insight.lowData && <Chip tone="notice">Under 3 months of data</Chip>}
        </div>

        <h3 className="display mt-5 text-[27px] leading-[1.15]">{insight.headline}</h3>

        <p className="mt-4 max-w-[54ch] text-[14px] leading-relaxed text-ink-2">
          {insight.evidence}
        </p>

        {/* mt-auto pins the action to the bottom so both cards align on it. */}
        <div className="mt-auto pt-6">
          <div className="rounded-xl border border-line bg-sunk p-4">
            <div className="eyebrow mb-2">What to do</div>
            <p className="text-[13.5px] leading-relaxed text-ink">{insight.action}</p>
          </div>
        </div>
      </div>
    </Card>
  );
}

/** The ranked runners-up. Present so the ranking is visible rather than hidden. */
export function InsightRunnersUp({ insights }: { insights: Insight[] }) {
  if (insights.length === 0) return null;
  return (
    <details className="group">
      <summary className="flex cursor-pointer items-center gap-2.5 py-2.5 text-[13px] text-ink-2 transition-colors hover:text-ink">
        <span aria-hidden className="text-ink-3 transition-transform group-open:rotate-90">
          ›
        </span>
        <span className="font-medium text-ink">{insights.length} more observations</span>
        <span className="text-ink-3">the rubric ranked below these two</span>
      </summary>

      <Card className="mt-2">
        <div className="divide-y divide-line">
          {insights.map((i, idx) => (
            <div key={i.kind} className="flex items-baseline gap-4 px-6 py-4">
              <span className="num w-5 shrink-0 text-[12px] text-ink-3">{idx + 3}</span>
              <div className="min-w-0 flex-1">
                <div className="text-[14px] font-medium leading-snug">{i.headline}</div>
                <p className="mt-1 text-[12.5px] leading-relaxed text-ink-3">{i.action}</p>
              </div>
              <span className="num shrink-0 text-[13.5px] text-ink-2">{i.figure}</span>
            </div>
          ))}
        </div>
      </Card>
    </details>
  );
}
