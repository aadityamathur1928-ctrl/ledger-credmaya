'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { monthLabel } from '@/lib/format';

/** Month selector. Partial months are labelled, never silently included. */
export function MonthPicker({
  months,
  selected,
  partialMonths,
}: {
  months: string[];
  selected: string;
  partialMonths: string[];
}) {
  const router = useRouter();
  const params = useSearchParams();

  return (
    <select
      value={selected}
      onChange={(e) => {
        const next = new URLSearchParams(params.toString());
        next.set('month', e.target.value);
        router.push(`?${next.toString()}`, { scroll: false });
      }}
      aria-label="Select month"
      className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[13.5px] outline-none transition-colors hover:border-line-strong"
    >
      {months.map((m) => (
        <option key={m} value={m}>
          {monthLabel(m)}
          {partialMonths.includes(m) ? ' (in progress)' : ''}
        </option>
      ))}
    </select>
  );
}
