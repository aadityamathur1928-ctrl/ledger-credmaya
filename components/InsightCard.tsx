import type { Insight } from '@/lib/finance/insights';
import { Card, Chip } from './ui';

/**
 * One of the two observations. A headline, the number, one line of evidence,
 * one concrete action. Nothing else — this is the whole point of the app.
 */
export function InsightCard({ insight, rank }: { insight: Insight; rank: number }) {
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-2">
          <span className="grid h-5 w-5 place-items-center rounded-full bg-accent text-[11px] font-semibold text-white">
            {rank}
          </span>
          {insight.lowData && <Chip tone="warn">Based on under 3 months</Chip>}
        </div>
        <span className="shrink-0 text-[19px] font-semibold tracking-tight tnum text-accent">
          {insight.figure}
        </span>
      </div>

      <h3 className="mt-3 text-[17px] font-semibold leading-snug tracking-tight">
        {insight.headline}
      </h3>

      <p className="mt-2 text-[13.5px] leading-relaxed text-ink-muted">{insight.evidence}</p>

      <div className="mt-4 border-t border-line pt-3">
        <div className="text-[11.5px] font-medium uppercase tracking-wide text-ink-faint">
          What to do
        </div>
        <p className="mt-1 text-[13.5px] leading-relaxed">{insight.action}</p>
      </div>
    </Card>
  );
}

/** The ranked runners-up, collapsed. Present so the ranking is visible, not hidden. */
export function InsightRunnersUp({ insights }: { insights: Insight[] }) {
  if (insights.length === 0) return null;
  return (
    <details className="group rounded-xl border border-line bg-surface">
      <summary className="cursor-pointer list-none px-5 py-3.5 text-[13.5px] text-ink-muted marker:hidden hover:text-ink">
        <span className="font-medium text-ink">{insights.length} more observations</span>{' '}
        ranked below these two
        <span className="float-right text-ink-faint transition-transform group-open:rotate-90">›</span>
      </summary>
      <div className="border-t border-line">
        {insights.map((i, idx) => (
          <div
            key={i.kind}
            className="flex items-baseline justify-between gap-4 border-b border-line px-5 py-3 last:border-b-0"
          >
            <div className="min-w-0">
              <div className="flex items-baseline gap-2">
                <span className="text-[12px] tnum text-ink-faint">{idx + 3}</span>
                <span className="text-[13.5px] font-medium">{i.headline}</span>
              </div>
              <p className="mt-0.5 pl-5 text-[12.5px] leading-relaxed text-ink-muted">{i.action}</p>
            </div>
            <span className="shrink-0 text-[13px] tnum text-ink-muted">{i.figure}</span>
          </div>
        ))}
      </div>
    </details>
  );
}
