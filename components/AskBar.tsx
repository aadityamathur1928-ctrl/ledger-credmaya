'use client';

import { useState } from 'react';
import { inr, percent, dateLabel, monthLabel, cn } from '@/lib/format';
import { Card, Chip } from './ui';

/**
 * "Ask your money".
 *
 * The LLM is additive, never load-bearing: if this input fails, every number on
 * every other screen is unaffected. That degradation is visible, not hidden.
 */

interface AskResponse {
  outcome: 'ok' | 'unsupported' | 'unavailable' | 'error';
  answer?: string | null;
  /** Which provider and model produced the sentence. */
  model?: string | null;
  message?: string;
  reason?: string;
  plan?: { metric: string; intent: string; groupBy: string };
  result?: {
    value: number | null;
    unit: 'inr' | 'percent' | 'count';
    groups: { key: string; value: number }[];
    comparison?: { value: number; delta: number; deltaPct: number | null };
    matchedCount: number;
    explanation: string;
    matched: {
      transactionId: string;
      date: string;
      merchant: string;
      category: string;
      amount: number;
      direction: string;
    }[];
  };
}

const EXAMPLES = [
  'How much did I spend on food last month?',
  'What changed between March and August?',
  'Am I spending more on Uber than last year?',
];

function formatValue(value: number | null, unit: 'inr' | 'percent' | 'count'): string {
  if (value === null) return '—';
  if (unit === 'inr') return inr(value);
  if (unit === 'percent') return percent(value);
  return String(Math.round(value));
}

function groupLabel(key: string): string {
  return /^\d{4}-\d{2}$/.test(key) ? monthLabel(key) : key;
}

export function AskBar() {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [res, setRes] = useState<AskResponse | null>(null);

  async function ask(q: string) {
    const trimmed = q.trim();
    if (!trimmed || loading) return;
    setLoading(true);
    setRes(null);
    try {
      const r = await fetch('/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: trimmed }),
      });
      setRes((await r.json()) as AskResponse);
    } catch {
      setRes({ outcome: 'error', message: 'Could not reach the server. Try again.' });
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card className="overflow-hidden">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void ask(question);
        }}
        className="flex items-center gap-2 p-2.5"
      >
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about your money…"
          aria-label="Ask a question about your spending"
          maxLength={500}
          className="min-w-0 flex-1 bg-transparent px-2.5 py-2 text-[14px] outline-none placeholder:text-ink-3"
        />
        <button
          type="submit"
          disabled={loading || !question.trim()}
          className="shrink-0 rounded-lg bg-accent px-3.5 py-2 text-[13.5px] font-medium text-white transition-opacity disabled:opacity-40"
        >
          {loading ? 'Thinking…' : 'Ask'}
        </button>
      </form>

      <div className="flex flex-wrap gap-1.5 border-t border-line px-3 py-2.5">
        {EXAMPLES.map((e) => (
          <button
            key={e}
            type="button"
            onClick={() => {
              setQuestion(e);
              void ask(e);
            }}
            className="rounded-full border border-line px-2.5 py-1 text-[12px] text-ink-2 transition-colors hover:border-line-2 hover:text-ink"
          >
            {e}
          </button>
        ))}
      </div>

      {res && (
        <div className="border-t border-line p-4">
          {res.outcome === 'ok' && res.result ? (
            <div>
              {/* The number comes from the engine. The sentence is the only LLM output. */}
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="text-[24px] font-semibold tracking-tight num">
                  {formatValue(res.result.value, res.result.unit)}
                </span>
                {res.result.comparison && (
                  <span
                    className={cn(
                      'text-[13px] font-medium num',
                      res.result.comparison.delta > 0 ? 'text-critical' : 'text-positive',
                    )}
                  >
                    {res.result.comparison.delta > 0 ? '↑' : '↓'}{' '}
                    {inr(Math.abs(res.result.comparison.delta))} vs{' '}
                    {inr(res.result.comparison.value)}
                  </span>
                )}
              </div>

              {res.answer && (
                <p className="mt-2 text-[14px] leading-relaxed text-ink">{res.answer}</p>
              )}

              {res.result.groups.length > 1 && (
                <div className="mt-3 grid gap-1 border-t border-line pt-3 sm:grid-cols-2">
                  {res.result.groups.slice(0, 12).map((g) => (
                    <div key={g.key} className="flex items-baseline justify-between gap-3 py-0.5">
                      <span className="truncate text-[13px] text-ink-2">{groupLabel(g.key)}</span>
                      <span className="shrink-0 text-[13px] num">{inr(g.value)}</span>
                    </div>
                  ))}
                </div>
              )}

              {res.result.matched.length > 0 && (
                <details className="mt-3 border-t border-line pt-3">
                  <summary className="cursor-pointer text-[12.5px] text-ink-2 hover:text-ink">
                    {res.result.matchedCount} transaction
                    {res.result.matchedCount === 1 ? '' : 's'} behind this number
                  </summary>
                  <div className="mt-2 max-h-56 overflow-y-auto">
                    {res.result.matched.map((t) => (
                      <div
                        key={t.transactionId}
                        className="flex items-baseline justify-between gap-3 border-b border-line py-1.5 text-[12.5px] last:border-b-0"
                      >
                        <span className="w-[84px] shrink-0 num text-ink-3">
                          {dateLabel(t.date)}
                        </span>
                        <span className="flex-1 truncate">{t.merchant}</span>
                        <span className="shrink-0 num">{inr(t.amount)}</span>
                      </div>
                    ))}
                  </div>
                </details>
              )}

              <p className="mt-3 text-[11.5px] leading-relaxed text-ink-3">
                Every figure here was computed from your transactions in TypeScript.
                {res.model ? ` ${res.model} ` : ' The model '}
                only turned your question into a query and the result into a sentence.
              </p>
            </div>
          ) : (
            <div className="flex items-start gap-2.5">
              <Chip tone={res.outcome === 'unavailable' ? 'notice' : 'neutral'}>
                {res.outcome === 'unavailable' ? 'Ask unavailable' : "Couldn't answer"}
              </Chip>
              <p className="flex-1 text-[13.5px] leading-relaxed text-ink-2">
                {res.message ?? res.reason}
              </p>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
