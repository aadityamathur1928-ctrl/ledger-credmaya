import type { Insight } from '@/lib/finance/insights';
import { Card, Chip } from './ui';

/**
 * One of the two observations.
 *
 * The rank rail encodes something true — where the rubric placed this — rather than
 * decorating. The figure appears once, in the card's own hierarchy, not twice.
 */
export function InsightCard({ insight, rank }: { insight: Insight; rank: number }) {
  return (
    <Card lift className="relative flex flex-col overflow-hidden pl-1">
      <span
        aria-hidden
        className="absolute inset-y-0 left-0 w-1"
        style={{ background: rank === 1 ? 'var(--accent)' : 'var(--line-2)' }}
      />
      <div className="flex flex-1 flex-col p-6">
        <div className="flex items-center gap-2">
          <span className="eyebrow">Observation {rank}</span>
          {insight.lowData && <Chip tone="notice">Under 3 months of data</Chip>}
        </div>

        <h3 className="display mt-3 text-[21px] font-semibold leading-[1.25]">
          {insight.headline}
        </h3>

        <p className="mt-3 max-w-[52ch] text-[14px] leading-relaxed text-ink-2">
          {insight.evidence}
        </p>

        {/* mt-auto pins the action block to the bottom, so both cards align on it. */}
        <div className="mt-auto pt-5">
          <div className="rounded-xl bg-surface-sunk p-4">
            <div className="eyebrow mb-1.5">What to do</div>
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
      <summary className="flex cursor-pointer items-center gap-2 py-2 text-[13px] text-ink-2 transition-colors hover:text-ink">
        <span
          aria-hidden
          className="text-ink-3 transition-transform group-open:rotate-90"
        >
          ›
        </span>
        <span className="font-medium">{insights.length} more observations</span>
        <span className="text-ink-3">the rubric ranked below these two</span>
      </summary>

      <Card className="mt-1 divide-y divide-line">
        {insights.map((i, idx) => (
          <div key={i.kind} className="flex items-baseline gap-4 px-5 py-3.5">
            <span className="num w-5 shrink-0 text-[12px] text-ink-3">{idx + 3}</span>
            <div className="min-w-0 flex-1">
              <div className="text-[13.5px] font-medium leading-snug">{i.headline}</div>
              <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink-3">{i.action}</p>
            </div>
            <span className="num shrink-0 text-[13px] text-ink-2">{i.figure}</span>
          </div>
        ))}
      </Card>
    </details>
  );
}
