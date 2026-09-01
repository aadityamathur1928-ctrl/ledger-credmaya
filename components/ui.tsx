import { cn } from '@/lib/format';

/** Presentational primitives. No math lives in /components. */

export function Card({
  children,
  className,
  as: Tag = 'section',
  glow,
}: {
  children: React.ReactNode;
  className?: string;
  as?: 'section' | 'div' | 'article';
  glow?: boolean;
}) {
  return (
    <Tag
      className={cn(
        'card-edge overflow-hidden rounded-2xl border border-line bg-surface',
        glow && 'shadow-[0_0_0_1px_rgba(74,222,155,0.10),0_16px_48px_-24px_rgba(74,222,155,0.20)]',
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
    <div className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
      <div className="max-w-[62ch]">
        {eyebrow && <div className="eyebrow mb-2">{eyebrow}</div>}
        <h2 className="display text-[27px] leading-none">{title}</h2>
        {sub && <p className="mt-2.5 text-[13.5px] leading-relaxed text-ink-2">{sub}</p>}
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
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-medium ring-1 ring-inset',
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
        'num inline-flex items-center gap-1 text-[12.5px] font-semibold',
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

/** A supporting figure in the stat strip. */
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
          'num mt-2.5 text-[25px] font-semibold leading-none',
          tone === 'critical' && 'text-critical',
        )}
      >
        {value}
      </div>
      <div className="mt-2 min-h-[2.2em] text-[12.5px] leading-snug text-ink-3">{hint}</div>
    </div>
  );
}

/** A horizontal proportion bar. */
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
