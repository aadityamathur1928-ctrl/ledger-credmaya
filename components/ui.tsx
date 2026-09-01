import { cn } from '@/lib/format';

/** Presentational primitives. No math lives in /components. */

export function Card({
  children,
  className,
  as: Tag = 'section',
  lift,
}: {
  children: React.ReactNode;
  className?: string;
  as?: 'section' | 'div' | 'article';
  lift?: boolean;
}) {
  return (
    <Tag
      className={cn(
        'rounded-2xl border border-line bg-surface',
        lift ? 'shadow-lift' : 'shadow-card',
        className,
      )}
    >
      {children}
    </Tag>
  );
}

export function SectionHeading({
  eyebrow,
  title,
  sub,
  right,
}: {
  eyebrow?: string;
  title: string;
  sub?: string;
  right?: React.ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
      <div className="max-w-[64ch]">
        {eyebrow && <div className="eyebrow mb-1.5">{eyebrow}</div>}
        <h2 className="display text-[20px] font-semibold leading-tight">{title}</h2>
        {sub && <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-2">{sub}</p>}
      </div>
      {right && <div className="shrink-0">{right}</div>}
    </div>
  );
}

const CHIP_TONE = {
  neutral: 'bg-surface-sunk text-ink-2 ring-line',
  accent: 'bg-accent-wash text-accent-ink-ink ring-transparent',
  critical: 'bg-critical-wash text-critical ring-transparent',
  positive: 'bg-positive-wash text-positive ring-transparent',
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
        'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-medium ring-1 ring-inset',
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
        'num inline-flex items-center gap-0.5 text-[12.5px] font-medium',
        good ? 'text-positive' : 'text-critical',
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
 * One figure in the glance band. `size` sets the hierarchy — the band has exactly one
 * lead figure, so the eye lands somewhere instead of scanning four equal numbers.
 */
export function Figure({
  label,
  value,
  hint,
  size = 'md',
  tone,
}: {
  label: string;
  value: string;
  hint?: React.ReactNode;
  size?: 'lg' | 'md';
  tone?: 'default' | 'critical';
}) {
  return (
    <div className="flex flex-col">
      <div className="eyebrow">{label}</div>
      <div
        className={cn(
          'num mt-2 font-semibold leading-none',
          size === 'lg' ? 'text-[32px]' : 'text-[22px]',
          tone === 'critical' && 'text-critical',
        )}
      >
        {value}
      </div>
      <div className="mt-2 min-h-[2.4em] text-[12.5px] leading-snug text-ink-3">{hint}</div>
    </div>
  );
}

/** Savings-rate ring. Pure SVG — no chart library for one number. */
export function Ring({ value, label }: { value: number | null; label: string }) {
  const size = 96;
  const stroke = 9;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = value === null ? 0 : Math.max(0, Math.min(1, value));
  const negative = value !== null && value < 0;

  return (
    <div className="flex items-center gap-4">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90" aria-hidden>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line)" strokeWidth={stroke} />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={negative ? 'var(--critical)' : 'var(--accent)'}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${pct * c} ${c}`}
          />
        </svg>
        <div className="absolute inset-0 grid place-items-center">
          <span
            className={cn(
              'num text-[19px] font-semibold leading-none',
              negative && 'text-critical',
            )}
          >
            {value === null ? '—' : `${(value * 100).toFixed(1)}%`}
          </span>
        </div>
      </div>
      <div className="text-[13px] leading-snug text-ink-2">{label}</div>
    </div>
  );
}

/** A thin proportion bar, used in the category list. */
export function Bar({
  fraction,
  tone = 'accent',
}: {
  fraction: number;
  tone?: 'accent' | 'muted';
}) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-sunk">
      <div
        className={cn('h-full rounded-full', tone === 'accent' ? 'bg-accent' : 'bg-line-2')}
        style={{ width: `${Math.max(1.5, Math.min(100, fraction * 100))}%` }}
      />
    </div>
  );
}
