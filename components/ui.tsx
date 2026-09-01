import { cn } from '@/lib/format';

/** Presentational primitives. No math lives in /components. */

export function Card({
  children,
  className,
  as: Tag = 'section',
  accent,
}: {
  children: React.ReactNode;
  className?: string;
  as?: 'section' | 'div' | 'article';
  accent?: boolean;
}) {
  return (
    <Tag
      className={cn(
        'overflow-hidden rounded-2xl border bg-surface',
        accent ? 'ring-accent' : 'border-line',
        className,
      )}
    >
      {children}
    </Tag>
  );
}

/**
 * Section headings are set in the display face — heavy, condensed, uppercase — with
 * the accent falling on the payoff word rather than the whole line.
 */
export function SectionHeading({
  eyebrow,
  title,
  accentWord,
  sub,
  right,
}: {
  eyebrow?: string;
  title: string;
  /** Rendered in the accent, appended to the title. */
  accentWord?: string;
  sub?: string;
  right?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="max-w-[62ch]">
        {eyebrow && <div className="eyebrow mb-2.5">{eyebrow}</div>}
        <h2 className="display text-[38px]">
          {title}
          {accentWord && <span className="text-accent"> {accentWord}</span>}
        </h2>
        {sub && <p className="mt-3 text-[13.5px] leading-relaxed text-ink-2">{sub}</p>}
      </div>
      {right && <div className="shrink-0">{right}</div>}
    </div>
  );
}

const CHIP_TONE = {
  neutral: 'bg-raised text-ink-2 ring-line-2',
  accent: 'bg-accent-wash text-accent ring-transparent',
  critical: 'bg-critical-wash text-critical ring-transparent',
  positive: 'bg-accent-wash text-accent ring-transparent',
  notice: 'bg-notice-wash text-notice ring-transparent',
} as const;

export function Chip({
  children,
  tone = 'neutral',
}: {
  children: React.ReactNode;
  tone?: keyof typeof CHIP_TONE;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wider ring-1 ring-inset',
        CHIP_TONE[tone],
      )}
    >
      {children}
    </span>
  );
}

/**
 * A delta. For spending, up is bad — the caller passes the semantics, and the arrow
 * means direction is never encoded by colour alone.
 */
export function Delta({
  value,
  goodDirection = 'down',
  className,
}: {
  value: number | null;
  goodDirection?: 'up' | 'down';
  className?: string;
}) {
  if (value === null || !Number.isFinite(value) || Math.abs(value) < 0.005) {
    return <span className={cn('num text-[12.5px] text-ink-3', className)}>—</span>;
  }
  const rising = value > 0;
  const good = goodDirection === 'up' ? rising : !rising;
  return (
    <span
      className={cn(
        'num inline-flex items-center gap-1 text-[13px] font-bold',
        good ? 'text-accent' : 'text-critical',
        className,
      )}
    >
      <span aria-hidden>{rising ? '↑' : '↓'}</span>
      {Math.abs(value * 100).toFixed(0)}%
      <span className="sr-only">{rising ? 'up' : 'down'}</span>
    </span>
  );
}

/**
 * A stat card with a ring badge — the unit of layout in this design.
 * The ring carries a proportion where one exists, so the badge is information.
 */
export function StatCard({
  label,
  value,
  hint,
  ring,
  badge,
  tone = 'default',
}: {
  label: string;
  value: string;
  hint?: React.ReactNode;
  /** 0–1. Renders a progress ring. */
  ring?: number;
  /** Short text inside the ring, e.g. '32%'. */
  badge?: string;
  tone?: 'default' | 'critical' | 'accent';
}) {
  const stroke = tone === 'critical' ? 'var(--critical)' : 'var(--accent)';
  const size = 46;
  const w = 4;
  const r = (size - w) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(1, ring ?? 0));

  return (
    <div className="flex items-center gap-4 rounded-xl border border-line bg-raised p-4">
      {ring !== undefined && (
        <div className="relative shrink-0" style={{ width: size, height: size }}>
          <svg width={size} height={size} className="-rotate-90" aria-hidden>
            <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line-2)" strokeWidth={w} />
            <circle
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke={stroke}
              strokeWidth={w}
              strokeLinecap="round"
              strokeDasharray={`${pct * c} ${c}`}
            />
          </svg>
          {badge && (
            <div className="absolute inset-0 grid place-items-center">
              <span className="num text-[11px] font-bold">{badge}</span>
            </div>
          )}
        </div>
      )}
      <div className="min-w-0">
        <div className="eyebrow">{label}</div>
        <div
          className={cn(
            'num mt-1 text-[21px] font-bold leading-none',
            tone === 'critical' && 'text-critical',
            tone === 'accent' && 'text-accent',
          )}
        >
          {value}
        </div>
        {hint && <div className="mt-1 text-[12px] leading-snug text-ink-3">{hint}</div>}
      </div>
    </div>
  );
}

/** A plain figure, for grids where a ring would be noise. */
export function Figure({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: React.ReactNode;
  tone?: 'default' | 'critical';
}) {
  return (
    <div className="flex flex-col">
      <div className="eyebrow">{label}</div>
      <div
        className={cn(
          'num mt-2.5 text-[26px] font-bold leading-none',
          tone === 'critical' && 'text-critical',
        )}
      >
        {value}
      </div>
      <div className="mt-2 min-h-[2.2em] text-[12px] leading-snug text-ink-3">{hint}</div>
    </div>
  );
}

export function Bar({
  fraction,
  tone = 'accent',
}: {
  fraction: number;
  tone?: 'accent' | 'muted' | 'critical';
}) {
  const colour =
    tone === 'accent' ? 'bg-accent' : tone === 'critical' ? 'bg-critical' : 'bg-line-2';
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-sunk">
      <div
        className={cn('h-full rounded-full', colour)}
        style={{ width: `${Math.max(1.5, Math.min(100, fraction * 100))}%` }}
      />
    </div>
  );
}
