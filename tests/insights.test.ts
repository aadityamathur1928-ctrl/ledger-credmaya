import { describe, it, expect } from 'vitest';
import { buildModel } from '@/lib/finance/model';
import { rankInsights } from '@/lib/finance/insights';

const model = buildModel();
const insights = model.insights;
const kinds = insights.map((i) => i.kind);

describe('the ranking rubric (§6)', () => {
  it('scores every insight as impactINR × confidence × actionability', () => {
    for (const i of insights) {
      expect(i.score).toBeCloseTo(i.impactInr * i.confidence * i.actionability, 6);
      expect(i.confidence).toBeGreaterThan(0);
      expect(i.confidence).toBeLessThanOrEqual(1);
      expect(i.actionability).toBeGreaterThan(0);
      expect(i.actionability).toBeLessThanOrEqual(1);
    }
  });

  it('returns insights sorted by score, descending', () => {
    const scores = insights.map((i) => i.score);
    expect([...scores].sort((a, b) => b - a)).toEqual(scores);
  });

  it('ranks categoryDrift and idleSurplus in the top 2 (§10)', () => {
    expect(kinds.slice(0, 2).sort()).toEqual(['categoryDrift', 'idleSurplus']);
  });
});

describe('what the rubric demotes — the point of having one', () => {
  it('ranks the subscription insight below both headline insights', () => {
    const subs = kinds.indexOf('recurringWaste');
    expect(subs).toBeGreaterThan(1);
    // ₹9,216/yr is noise against ₹18,00,000 of income.
    const waste = insights.find((i) => i.kind === 'recurringWaste')!;
    expect(waste.impactInr).toBe(9216);
    expect(waste.actionability).toBe(1); // maximally actionable and still demoted
    expect(waste.score).toBeLessThan(insights[0].score);
  });

  it('demotes the April outlier despite its size, because it already happened', () => {
    const outlier = insights.find((i) => i.kind === 'outlierSpend')!;
    expect(outlier.impactInr).toBe(84_900);
    expect(outlier.actionability).toBeLessThan(0.25);
    expect(kinds.indexOf('outlierSpend')).toBeGreaterThan(1);
  });

  it('surfaces the duplicate charges but does not lead with ₹3,388', () => {
    const dup = insights.find((i) => i.kind === 'duplicateCharges')!;
    expect(dup.impactInr).toBe(3388);
    expect(kinds.indexOf('duplicateCharges')).toBeGreaterThan(1);
  });
});

describe('insight #1 — idle surplus', () => {
  const idle = insights.find((i) => i.kind === 'idleSurplus')!;

  it('measures ~₹55,000/month of unallocated surplus', () => {
    const avg = (idle.meta!.avgUnallocated as number);
    expect(avg).toBeGreaterThan(50_000);
    expect(avg).toBeLessThan(60_000);
  });

  it('notes that only ₹65,000 was ever swept out, in 2 transfers', () => {
    expect(idle.meta!.sweptOut).toBe(65_000);
    expect(idle.meta!.sweepCount).toBe(2);
  });

  it('mentions the concurrent loan EMI', () => {
    expect(idle.headline).toMatch(/loan interest/i);
  });

  it('describes money movement without recommending an instrument (§7.4)', () => {
    const text = `${idle.headline} ${idle.evidence} ${idle.action}`.toLowerCase();
    for (const banned of ['index fund', 'mutual fund', 'buy ', 'invest in', 'returns of', 'stock', 'nifty']) {
      expect(text, `must not contain "${banned}"`).not.toContain(banned);
    }
  });
});

describe('insight #2 — lifestyle creep', () => {
  const drift = insights.find((i) => i.kind === 'categoryDrift')!;

  it('measures the discretionary rise as ~85% on flat income', () => {
    const base = drift.meta!.baseAvg as number;
    const recent = drift.meta!.recentAvg as number;
    expect(base).toBeCloseTo(14_215, -2);
    expect(recent).toBeCloseTo(26_366, -2);
    expect((recent - base) / base).toBeCloseTo(0.85, 1);
  });

  it('annualises the impact at roughly ₹1.46L', () => {
    expect(drift.impactInr).toBeGreaterThan(140_000);
    expect(drift.impactInr).toBeLessThan(150_000);
  });

  it('cites the savings-rate fall from 49.1% to 31.6%', () => {
    expect(drift.evidence).toContain('49.1%');
    expect(drift.evidence).toContain('31.6%');
  });

  it('is built from Shopping/Entertainment plus Dining', () => {
    expect(drift.meta!.categories).toEqual(['Shopping/Entertainment', 'Dining']);
  });
});

describe('confidence and safety', () => {
  it('gives every insight a plain-English headline, evidence and one action', () => {
    for (const i of insights) {
      expect(i.headline.length).toBeGreaterThan(10);
      expect(i.evidence.length).toBeGreaterThan(20);
      expect(i.action.length).toBeGreaterThan(10);
      expect(i.figure.length).toBeGreaterThan(0);
    }
  });

  it('never claims a specific security, tax position or product anywhere (§7.4)', () => {
    const all = insights.map((i) => `${i.headline} ${i.evidence} ${i.action}`).join(' ').toLowerCase();
    for (const banned of ['you should buy', 'guaranteed', 'tax-free', 'best fund', 'we recommend investing']) {
      expect(all).not.toContain(banned);
    }
  });

  it('labels insights as low-data when fewer than 3 complete months exist', () => {
    const short = { ...model, monthly: model.monthly.slice(0, 2) };
    const ranked = rankInsights({
      transactions: short.transactions,
      monthly: short.monthly,
      recurring: short.recurring,
    });
    for (const i of ranked) expect(i.lowData).toBe(true);
    // With a full year, nothing is flagged low-data.
    for (const i of insights) expect(i.lowData).toBeFalsy();
  });

  it('generates candidates rather than hardcoding two answers', () => {
    expect(insights.length).toBeGreaterThanOrEqual(5);
    expect(new Set(kinds).size).toBe(kinds.length);
  });
});
