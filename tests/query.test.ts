import { describe, it, expect } from 'vitest';
import { buildModel } from '@/lib/finance/model';
import { executeQuery, planVocabulary } from '@/lib/finance/query';
import { QueryPlanSchema, ModelOutputSchema, isUnsupported } from '@/lib/ai/schema';
import type { QueryPlan } from '@/lib/ai/schema';

const model = buildModel();
const plan = (p: unknown): QueryPlan => QueryPlanSchema.parse(p);

describe('the QueryPlan contract is the security boundary (§7.2)', () => {
  it('accepts a well-formed plan', () => {
    expect(() =>
      plan({
        intent: 'aggregate', metric: 'spend',
        filters: { categories: ['Dining'], dateFrom: '2026-08-01', dateTo: '2026-08-31' },
        groupBy: 'none',
      }),
    ).not.toThrow();
  });

  it('rejects an invented category — enums, not free strings', () => {
    expect(() =>
      plan({ intent: 'aggregate', metric: 'spend', filters: { categories: ['Crypto'] }, groupBy: 'none' }),
    ).toThrow();
  });

  it('rejects an invented metric, intent and groupBy', () => {
    const base = { intent: 'aggregate', metric: 'spend', filters: {}, groupBy: 'none' };
    expect(() => plan({ ...base, metric: 'profit' })).toThrow();
    expect(() => plan({ ...base, intent: 'delete' })).toThrow();
    expect(() => plan({ ...base, groupBy: 'user_id' })).toThrow();
  });

  it('rejects a malformed date and a negative minAmount', () => {
    const base = { intent: 'aggregate', metric: 'spend', groupBy: 'none' };
    expect(() => plan({ ...base, filters: { dateFrom: 'last tuesday' } })).toThrow();
    expect(() => plan({ ...base, filters: { minAmount: -5 } })).toThrow();
  });

  it('caps limit so no plan can ask for the whole ledger', () => {
    const base = { intent: 'list', metric: 'spend', filters: {}, groupBy: 'none' };
    expect(() => plan({ ...base, limit: 500 })).toThrow();
    expect(plan({ ...base, limit: 50 }).limit).toBe(50);
  });

  it('offers no field in which SQL or code could be smuggled', () => {
    const parsed = plan({
      intent: 'aggregate', metric: 'spend', groupBy: 'none',
      filters: { categories: ['Dining'] },
      // A model that emits these must not have them reach the executor.
      sql: 'DROP TABLE transactions', eval: 'process.exit(1)', __proto__: { admin: true },
    } as unknown);
    expect(Object.keys(parsed).sort()).toEqual(['filters', 'groupBy', 'intent', 'metric']);
    expect('sql' in parsed).toBe(false);
  });

  it('accepts an explicit unsupported outcome instead of a hallucinated answer', () => {
    const out = ModelOutputSchema.parse({ unsupported: true, reason: 'asks for investment advice' });
    expect(isUnsupported(out)).toBe(true);
  });

  it('rejects anything that is neither a plan nor an unsupported outcome', () => {
    expect(() => ModelOutputSchema.parse({ answer: 'You spent ₹50,000' })).toThrow();
    expect(() => ModelOutputSchema.parse('₹50,000')).toThrow();
    expect(() => ModelOutputSchema.parse(null)).toThrow();
  });
});

describe('deterministic execution — all arithmetic happens here', () => {
  it('sums August dining spend from the ledger, not from a model', () => {
    const r = executeQuery(model, plan({
      intent: 'aggregate', metric: 'spend',
      filters: { categories: ['Dining'], dateFrom: '2026-08-01', dateTo: '2026-08-31' },
      groupBy: 'none',
    }));
    const expected = model.monthly.find((m) => m.month === '2026-08')!.byCategory['Dining'];
    expect(r.value).toBe(expected);
    expect(r.unit).toBe('inr');
  });

  it('returns the savings rate for August as 31.6%', () => {
    const r = executeQuery(model, plan({
      intent: 'aggregate', metric: 'savingsRate',
      filters: { dateFrom: '2026-08-01', dateTo: '2026-08-31' }, groupBy: 'none',
    }));
    expect(r.unit).toBe('percent');
    expect(r.value!).toBeCloseTo(0.316, 3);
  });

  it('totals full-year income at ₹18,00,000', () => {
    const r = executeQuery(model, plan({
      intent: 'aggregate', metric: 'income',
      filters: { dateFrom: '2025-09-01', dateTo: '2026-08-31' }, groupBy: 'none',
    }));
    expect(r.value).toBe(1_800_000);
  });

  it('never lets an internal transfer count as spend', () => {
    const r = executeQuery(model, plan({
      intent: 'aggregate', metric: 'spend',
      filters: { dateFrom: '2025-09-01', dateTo: '2026-08-31' }, groupBy: 'none',
    }));
    // Equals the golden 12-month expenditure exactly — no card bill payments included.
    expect(r.value).toBe(1_051_937);
    expect(r.matched.every((t) => t.flowType !== 'INTERNAL')).toBe(true);
  });

  it('excludes duplicate rows from every answer', () => {
    const r = executeQuery(model, plan({
      intent: 'list', metric: 'spend', filters: { merchants: ['Uber'] }, groupBy: 'none', limit: 50,
    }));
    expect(r.matched.some((t) => t.isDuplicate)).toBe(false);
    expect(r.matchedCount).toBe(50); // 54 Uber rows minus 4 flagged duplicates
  });

  it('resolves a canonical merchant across all its raw spellings', () => {
    const r = executeQuery(model, plan({
      intent: 'aggregate', metric: 'count', filters: { merchants: ['Swiggy'] }, groupBy: 'none',
    }));
    // 28 raw Swiggy rows (incl. Bundl Technologies) minus 2 flagged duplicates.
    expect(r.value).toBe(26);
  });

  it('compares two windows and reports the delta', () => {
    const r = executeQuery(model, plan({
      intent: 'compare', metric: 'spend',
      filters: { categories: ['Shopping/Entertainment'], dateFrom: '2026-08-01', dateTo: '2026-08-31' },
      compareTo: { dateFrom: '2025-09-01', dateTo: '2025-09-30' },
      groupBy: 'none',
    }));
    expect(r.comparison).toBeDefined();
    expect(r.comparison!.delta).toBe(r.value! - r.comparison!.value);
    expect(r.comparison!.deltaPct).toBeGreaterThan(0); // shopping rose over the year
  });

  it('suppresses a percentage delta on a base under ₹1,000', () => {
    const r = executeQuery(model, plan({
      intent: 'compare', metric: 'spend',
      filters: { categories: ['Subscription'], merchants: ['Spotify'], dateFrom: '2026-08-01', dateTo: '2026-08-31' },
      compareTo: { dateFrom: '2025-09-01', dateTo: '2025-09-30' },
      groupBy: 'none',
    }));
    expect(r.comparison!.value).toBe(119);
    expect(r.comparison!.deltaPct).toBeNull(); // 119 is below the floor — no meaningless %
  });

  it('groups by month, category and merchant with only whitelisted keys', () => {
    const byMonth = executeQuery(model, plan({
      intent: 'trend', metric: 'spend',
      filters: { categories: ['Dining'], dateFrom: '2025-09-01', dateTo: '2026-08-31' },
      groupBy: 'month',
    }));
    expect(byMonth.groups).toHaveLength(12);
    expect(byMonth.groups[0].key).toBe('2025-09');
    expect(byMonth.groups.reduce((s, g) => s + g.value, 0)).toBe(42_794);

    const byMerchant = executeQuery(model, plan({
      intent: 'aggregate', metric: 'spend',
      filters: { categories: ['Transport'] }, groupBy: 'merchant',
    }));
    expect(byMerchant.groups[0].key).toBe('Uber'); // one entity, not four spellings
  });

  it('returns the rows behind the number so the answer is falsifiable', () => {
    const r = executeQuery(model, plan({
      intent: 'list', metric: 'spend',
      filters: { categories: ['Dining'], dateFrom: '2026-08-01', dateTo: '2026-08-31' },
      groupBy: 'none', limit: 5,
    }));
    expect(r.matched.length).toBeLessThanOrEqual(5);
    expect(r.matchedCount).toBeGreaterThanOrEqual(r.matched.length);
    for (const t of r.matched) expect(t.category).toBe('Dining');
    expect(r.explanation).toContain('spending');
  });

  it('returns zero rather than an error for a window with no matches', () => {
    const r = executeQuery(model, plan({
      intent: 'aggregate', metric: 'spend',
      filters: { categories: ['Housing'], dateFrom: '2020-01-01', dateTo: '2020-12-31' },
      groupBy: 'none',
    }));
    expect(r.value).toBe(0);
    expect(r.matchedCount).toBe(0);
  });

  it('is a pure function of the model and plan', () => {
    const p = plan({ intent: 'aggregate', metric: 'spend', filters: { categories: ['Dining'] }, groupBy: 'none' });
    const a = executeQuery(model, p);
    const b = executeQuery(model, p);
    expect(a.value).toBe(b.value);
    expect(model.transactions).toHaveLength(338); // executing a query mutates nothing
  });
});

describe('the vocabulary handed to the model', () => {
  const vocab = planVocabulary(model);

  it('offers canonical merchants only — never a raw statement string', () => {
    expect(vocab.merchants).toContain('Swiggy');
    expect(vocab.merchants).not.toContain('Bundl Technologies');
    expect(vocab.merchants).not.toContain('SWIGGY*ORDER');
  });

  it('never exposes the landlord as a named person', () => {
    expect(vocab.merchants.some((m) => /rahul|mehra/i.test(m))).toBe(false);
  });

  it('lists only complete months', () => {
    expect(vocab.months).toHaveLength(12);
    expect(vocab.months).not.toContain('2026-09');
    expect(vocab.months[vocab.months.length - 1]).toBe('2026-08');
  });
});

/**
 * The golden question set (§7.4 Ops). In production this runs in CI against the live
 * model to catch a prompt or model regression; here it asserts that each expected plan
 * executes to the number the deterministic engine independently produces.
 */
describe('golden questions', () => {
  const GOLDEN: Array<{ q: string; plan: unknown; expect: (v: number | null) => void }> = [
    {
      q: 'How much did I spend on food last month?',
      plan: { intent: 'aggregate', metric: 'spend', filters: { categories: ['Dining'], dateFrom: '2026-08-01', dateTo: '2026-08-31' }, groupBy: 'none' },
      expect: (v) => expect(v).toBe(model.monthly.find((m) => m.month === '2026-08')!.byCategory['Dining']),
    },
    {
      q: 'What is my savings rate this year?',
      plan: { intent: 'aggregate', metric: 'savingsRate', filters: { dateFrom: '2025-09-01', dateTo: '2026-08-31' }, groupBy: 'none' },
      expect: (v) => expect(v!).toBeCloseTo(0.416, 3),
    },
    {
      q: 'Am I spending more on Uber than last year?',
      plan: { intent: 'compare', metric: 'spend', filters: { merchants: ['Uber'], dateFrom: '2026-06-01', dateTo: '2026-08-31' }, compareTo: { dateFrom: '2025-09-01', dateTo: '2025-11-30' }, groupBy: 'none' },
      expect: (v) => expect(v).toBeGreaterThan(0),
    },
    {
      q: 'What did I spend on rent all year?',
      plan: { intent: 'aggregate', metric: 'spend', filters: { categories: ['Housing'], dateFrom: '2025-09-01', dateTo: '2026-08-31' }, groupBy: 'none' },
      expect: (v) => expect(v).toBe(336_000),
    },
    {
      q: 'Show my spending by category',
      plan: { intent: 'aggregate', metric: 'spend', filters: { dateFrom: '2025-09-01', dateTo: '2026-08-31' }, groupBy: 'category' },
      expect: (v) => expect(v).toBe(1_051_937),
    },
    {
      q: 'How many transactions did I make in April?',
      plan: { intent: 'aggregate', metric: 'count', filters: { dateFrom: '2026-04-01', dateTo: '2026-04-30' }, groupBy: 'none' },
      expect: (v) => expect(v).toBeGreaterThan(0),
    },
  ];

  it.each(GOLDEN)('$q', ({ plan: p, expect: assertion }) => {
    const parsed = QueryPlanSchema.parse(p);
    assertion(executeQuery(model, parsed).value);
  });
});
