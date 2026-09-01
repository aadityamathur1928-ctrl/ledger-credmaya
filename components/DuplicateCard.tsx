'use client';

import { useState } from 'react';
import { Card, Chip, SectionHeading } from './ui';
import { inr, dateLabel } from '@/lib/format';

export interface DuplicateRow {
  transactionId: string;
  duplicateOf?: string;
  date: string;
  merchant: string;
  amount: number;
  account: string;
}

/**
 * Duplicate review. These rows are already excluded from every total; this card asks
 * the user to confirm, because two identical same-day charges are occasionally real.
 * Dismiss/confirm is session-only — there is no database to persist a decision to.
 */
export function DuplicateCard({ rows, total }: { rows: DuplicateRow[]; total: number }) {
  const [resolved, setResolved] = useState<Record<string, 'confirmed' | 'dismissed'>>({});
  const open = rows.filter((r) => !resolved[r.transactionId]);

  if (rows.length === 0) return null;

  return (
    <section>
      <SectionHeading
        title="Possible duplicate charges"
        sub={`${rows.length} transactions match an earlier charge exactly. They are already excluded from your totals.`}
        right={<span className="text-[15px] font-semibold tnum">{inr(total)}</span>}
      />
      <Card>
        {open.length === 0 ? (
          <p className="p-5 text-[13.5px] text-ink-muted">
            All {rows.length} reviewed. Totals are unchanged — flagged duplicates were never
            counted.
          </p>
        ) : (
          open.map((r) => (
            <div
              key={r.transactionId}
              className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-4 py-3 last:border-b-0"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2">
                  <span className="text-[13.5px] font-medium">{r.merchant}</span>
                  <span className="text-[12.5px] tnum text-ink-faint">{dateLabel(r.date)}</span>
                </div>
                <div className="mt-0.5 text-[12px] text-ink-faint">
                  {r.transactionId} matches {r.duplicateOf} · {r.account}
                </div>
              </div>
              <span className="text-[14px] tnum">{inr(r.amount)}</span>
              <div className="flex gap-1.5">
                <button
                  onClick={() =>
                    setResolved((s) => ({ ...s, [r.transactionId]: 'confirmed' }))
                  }
                  className="rounded-md border border-line px-2.5 py-1 text-[12.5px] transition-colors hover:border-line-strong"
                >
                  It&rsquo;s a duplicate
                </button>
                <button
                  onClick={() =>
                    setResolved((s) => ({ ...s, [r.transactionId]: 'dismissed' }))
                  }
                  className="rounded-md border border-line px-2.5 py-1 text-[12.5px] text-ink-muted transition-colors hover:border-line-strong hover:text-ink"
                >
                  It&rsquo;s real
                </button>
              </div>
            </div>
          ))
        )}
      </Card>
      {Object.keys(resolved).length > 0 && open.length > 0 && (
        <p className="mt-2 px-1 text-[12px] text-ink-faint">
          {Object.keys(resolved).length} reviewed this session. With no database, these decisions
          are not persisted — see the README.
        </p>
      )}
    </section>
  );
}
