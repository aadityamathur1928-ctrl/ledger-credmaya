import { cn } from '@/lib/format';

/** Presentational primitives. No math lives in /components. */

export function Card({
  children,
  className,
  as: Tag = 'section',
}: {
  children: React.ReactNode;
  className?: string;
  as?: 'section' | 'div' | 'article';
}) {
  return (
    <Tag className={cn('rounded-xl border border-line bg-surface', className)}>{children}</Tag>
  );
}

export function SectionHeading({
  title,
  sub,
  right,
}: {
  title: string;
  sub?: string;
  right?: React.ReactNode;
}) {
  return (
    <div className="mb-3 flex items-end justify-between gap-4">
      <div>
        <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
        {sub && <p className="mt-0.5 text-[13px] text-ink-muted">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

const CHIP_TONE = {
  neutral: 'bg-ground text-ink-muted border-line',
  accent: 'bg-accent-soft text-accent border-transparent',
  up: 'bg-up-soft text-up border-transparent',
  down: 'bg-down-soft text-down border-transparent',
  warn: 'bg-warn-soft text-warn border-transparent',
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
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11.5px] font-medium',
        CHIP_TONE[tone],
      )}
    >
      {children}
    </span>
  );
}

/**
 * A delta. For spending, up is bad — so the tone is passed in by the caller that
 * knows the semantics, and the arrow means the direction is never colour-alone.
 */
export function Delta({
  value,
  goodDirection = 'down',
  className,
}: {
  /** Signed fraction, e.g. 0.18 for +18%. null renders '—'. */
  value: number | null;
  goodDirection?: 'up' | 'down';
  className?: string;
}) {
  if (value === null || !Number.isFinite(value)) {
    return <span className={cn('text-ink-faint tnum', className)}>—</span>;
  }
  if (Math.abs(value) < 0.0005) {
    return <span className={cn('text-ink-faint tnum', className)}>—</span>;
  }
  const rising = value > 0;
  const good = goodDirection === 'up' ? rising : !rising;
  return (
    <span className={cn('tnum font-medium', good ? 'text-down' : 'text-up', className)}>
      {rising ? '↑' : '↓'} {Math.abs(value * 100).toFixed(0)}%
    </span>
  );
}

/** A big number with its label. The unit of the whole product. */
export function Figure({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: React.ReactNode;
  tone?: 'default' | 'negative';
}) {
  return (
    <div>
      <div className="text-[12px] font-medium uppercase tracking-wide text-ink-faint">{label}</div>
      <div
        className={cn(
          'mt-1 text-[26px] font-semibold leading-none tracking-tight tnum',
          tone === 'negative' && 'text-up',
        )}
      >
        {value}
      </div>
      {hint && <div className="mt-1.5 text-[12.5px] text-ink-muted">{hint}</div>}
    </div>
  );
}

/** Savings-rate ring. Pure SVG — no chart library for one number. */
export function Ring({
  value,
  label,
}: {
  /** Fraction. Negative renders an empty ring in the "bad" tone. */
  value: number | null;
  label: string;
}) {
  const size = 84;
  const stroke = 8;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = value === null ? 0 : Math.max(0, Math.min(1, value));
  const negative = value !== null && value < 0;

  return (
    <div className="flex items-center gap-3">
      <svg width={size} height={size} className="shrink-0 -rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={negative ? 'var(--up)' : 'var(--accent)'}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${pct * c} ${c}`}
        />
      </svg>
      <div>
        <div className={cn('text-[22px] font-semibold leading-none tnum', negative && 'text-up')}>
          {value === null ? '—' : `${(value * 100).toFixed(1)}%`}
        </div>
        <div className="mt-1 text-[12.5px] text-ink-muted">{label}</div>
      </div>
    </div>
  );
}

/** A thin horizontal proportion bar, used in the category list. */
export function Bar({ fraction, tone = 'accent' }: { fraction: number; tone?: 'accent' | 'muted' }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-ground">
      <div
        className={cn('h-full rounded-full', tone === 'accent' ? 'bg-accent' : 'bg-line-strong')}
        style={{ width: `${Math.max(1, Math.min(100, fraction * 100))}%` }}
      />
    </div>
  );
}
