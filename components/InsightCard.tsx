import type { Insight } from '@/lib/finance/insights';
import { Card, Chip } from './ui';

/**
 * One of the two observations.
 *
 * The rank badge encodes where the rubric placed this — information, not decoration.
 * Rank 1 carries the accent ring; rank 2 does not, so the ordering reads before the
 * numbers do.
 */
export function InsightCard({ insight, rank }: { insight: Insight; rank: number }) {
  const lead = rank === 1;

  return (
    <Card accent={lead} className="flex flex-col">
      <div className="flex flex-1 flex-col p-7">
        <div className="flex items-center gap-3">
          <span
            className={
              lead
                ? 'grid h-8 w-8 place-items-center rounded-lg bg-accent text-[15px] font-extrabold text-ground'
                : 'grid h-8 w-8 place-items-center rounded-lg bg-raised text-[15px] font-extrabold text-ink-2 ring-1 ring-line-2'
            }
          >
            {rank}
          </span>
          <span className="eyebrow">{lead ? 'Highest impact' : 'Runner up'}</span>
          {insight.lowData && <Chip tone="notice">Under 3 months</Chip>}
        </div>

        <h3 className="display mt-5 text-[30px]">{insight.headline}</h3>

        <p className="mt-4 max-w-[54ch] text-[14px] leading-relaxed text-ink-2">
          {insight.evidence}
        </p>

        {/* mt-auto pins the action to the bottom so both cards align on it. */}
        <div className="mt-auto pt-6">
          <div className="rounded-xl border border-line bg-sunk p-4">
            <div className="eyebrow mb-2 text-accent">What to do</div>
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
      <summary className="flex cursor-pointer items-center gap-3 py-3 text-[12px] font-bold uppercase tracking-wider text-ink-2 transition-colors hover:text-ink">
        <span
          aria-hidden
          className="text-[16px] leading-none text-accent transition-transform group-open:rotate-90"
        >
          ›
        </span>
        <span>{insights.length} more observations</span>
        <span className="font-normal normal-case tracking-normal text-ink-3">
          ranked below these two
        </span>
      </summary>

      <Card className="mt-2">
        <div className="divide-y divide-line">
          {insights.map((i, idx) => (
            <div key={i.kind} className="flex items-baseline gap-4 px-6 py-4">
              <span className="num w-6 shrink-0 text-[13px] font-bold text-ink-3">
                {idx + 3}
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-[14px] font-semibold leading-snug">{i.headline}</div>
                <p className="mt-1 text-[12.5px] leading-relaxed text-ink-3">{i.action}</p>
              </div>
              <span className="num shrink-0 text-[14px] font-bold text-ink-2">{i.figure}</span>
            </div>
          ))}
        </div>
      </Card>
    </details>
  );
}
