'use client';

import { useState } from 'react';
import { Card, Chip, SectionHeading } from './ui';
import { inr, percent } from '@/lib/format';

interface Summary {
  transactions: number;
  skippedRows: number;
  months: number;
  income: number;
  expenditure: number;
  surplus: number;
  savingsRate: number | null;
  duplicates: number;
  duplicateTotal: number;
  recurringStreams: number;
  topInsight: { headline: string; figure: string } | null;
}

/**
 * Run the same pipeline on your own statement.
 * The file never leaves the request: no disk, no logs, no database.
 */
export function CsvUpload() {
  const [state, setState] = useState<
    { kind: 'idle' } | { kind: 'busy' } | { kind: 'done'; summary: Summary } | { kind: 'error'; message: string }
  >({ kind: 'idle' });

  async function upload(file: File) {
    setState({ kind: 'busy' });
    try {
      const text = await file.text();
      const r = await fetch('/api/analyze', { method: 'POST', body: text });
      const json = await r.json();
      setState(json.ok ? { kind: 'done', summary: json.summary } : { kind: 'error', message: json.message });
    } catch {
      setState({ kind: 'error', message: 'Could not read that file.' });
    }
  }

  return (
    <section>
      <SectionHeading
        title="Run this on your own statement"
        sub="Parsed in the request and discarded. Nothing is written to disk, logged or stored — there is no database to store it in."
      />
      <Card className="p-5">
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-line px-3 py-2 text-[13.5px] transition-colors hover:border-line-strong">
          <input
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void upload(f);
            }}
          />
          {state.kind === 'busy' ? 'Computing…' : 'Choose a CSV'}
        </label>
        <span className="ml-3 text-[12.5px] text-ink-faint">
          Needs the same nine columns as the sample dataset.
        </span>

        {state.kind === 'error' && (
          <p className="mt-4 border-t border-line pt-4 text-[13.5px] text-ink-muted">
            {state.message}
          </p>
        )}

        {state.kind === 'done' && (
          <div className="mt-4 border-t border-line pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <Chip tone="accent">
                {state.summary.transactions} transactions · {state.summary.months} complete months
              </Chip>
              {state.summary.skippedRows > 0 && (
                <Chip tone="warn">{state.summary.skippedRows} rows skipped as invalid</Chip>
              )}
              {state.summary.duplicates > 0 && (
                <Chip>
                  {state.summary.duplicates} duplicates · {inr(state.summary.duplicateTotal)}
                </Chip>
              )}
              <Chip>{state.summary.recurringStreams} recurring streams</Chip>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-4">
              {[
                ['Income', inr(state.summary.income)],
                ['Spent', inr(state.summary.expenditure)],
                ['Surplus', inr(state.summary.surplus)],
                ['Savings rate', percent(state.summary.savingsRate)],
              ].map(([label, value]) => (
                <div key={label}>
                  <div className="text-[11.5px] uppercase tracking-wide text-ink-faint">{label}</div>
                  <div className="mt-0.5 text-[17px] font-semibold tnum">{value}</div>
                </div>
              ))}
            </div>

            {state.summary.topInsight && (
              <p className="mt-4 border-t border-line pt-3 text-[13.5px]">
                <span className="text-ink-faint">Top observation · </span>
                <span className="font-medium">{state.summary.topInsight.headline}</span>{' '}
                <span className="tnum text-accent">{state.summary.topInsight.figure}</span>
              </p>
            )}
          </div>
        )}
      </Card>
    </section>
  );
}
