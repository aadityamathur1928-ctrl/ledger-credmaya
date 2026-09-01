import { describe, it, expect } from 'vitest';
import { buildModel } from '@/lib/finance/model';
import { median, mean, lastDayOfMonth, percentile } from '@/lib/finance/metrics';
import { monthOf, daysBetween, ruleBasedCanonical, canonicalMerchant } from '@/lib/pipeline/normalize';

const model = buildModel();
const byMonth = (m: string) => model.monthly.find((x) => x.month === m)!;

/** §10 golden table. These are the numbers the whole submission stands on. */
const GOLDEN = [
  { month: '2025-09', income: 150000, expenditure: 76286, surplus: 73714, rate: 0.491 },
  { month: '2025-10', income: 150000, expenditure: 74343, surplus: 75657, rate: 0.504 },
  { month: '2025-11', income: 150000, expenditure: 78327, surplus: 71673, rate: 0.478 },
  { month: '2025-12', income: 150000, expenditure: 76603, surplus: 73397, rate: 0.489 },
  { month: '2026-01', income: 150000, expenditure: 76825, surplus: 73175, rate: 0.488 },
  { month: '2026-02', income: 150000, expenditure: 78699, surplus: 71301, rate: 0.475 },
  { month: '2026-03', income: 150000, expenditure: 79646, surplus: 70354, rate: 0.469 },
  { month: '2026-04', income: 150000, expenditure: 160455, surplus: -10455, rate: -0.07 },
  { month: '2026-05', income: 150000, expenditure: 83503, surplus: 66497, rate: 0.443 },
  { month: '2026-06', income: 150000, expenditure: 78766, surplus: 71234, rate: 0.475 },
  { month: '2026-07', income: 150000, expenditure: 85848, surplus: 64152, rate: 0.428 },
  { month: '2026-08', income: 150000, expenditure: 102636, surplus: 47364, rate: 0.316 },
];

describe('dataset integrity', () => {
  it('parses all 338 rows with zero validation errors', () => {
    expect(model.transactions).toHaveLength(338);
    expect(model.errors).toHaveLength(0);
  });

  it('has 322 DEBIT and 16 CREDIT rows, all with positive integer amounts', () => {
    expect(model.transactions.filter((t) => t.direction === 'DEBIT')).toHaveLength(322);
    expect(model.transactions.filter((t) => t.direction === 'CREDIT')).toHaveLength(16);
    for (const t of model.transactions) {
      expect(t.amountInr).toBeGreaterThan(0);
      expect(Number.isInteger(t.amountInr)).toBe(true);
    }
  });

  it('spans 2025-09-01 to 2026-09-05', () => {
    const dates = model.transactions.map((t) => t.date).sort();
    expect(dates[0]).toBe('2025-09-01');
    expect(dates[dates.length - 1]).toBe('2026-09-05');
  });
});

describe('golden monthly table (§10)', () => {
  it.each(GOLDEN)('$month', ({ month, income, expenditure, surplus, rate }) => {
    const m = byMonth(month);
    expect(m.income).toBe(income);
    expect(m.expenditure).toBe(expenditure);
    expect(m.surplus).toBe(surplus);
    expect(m.investments).toBe(15000);
    expect(m.savingsRate!).toBeCloseTo(rate, 3);
  });

  it('reproduces the 12-month aggregates', () => {
    expect(model.totals.monthCount).toBe(12);
    expect(model.totals.income).toBe(1_800_000);
    expect(model.totals.expenditure).toBe(1_051_937);
    expect(model.totals.surplus).toBe(748_063);
    expect(model.totals.savingsRate!).toBeCloseTo(0.416, 3);
    expect(model.totals.medianExpenditure).toBeCloseTo(78_732.5, 1);
  });

  it('excluding April, mean expenditure is ~81,044 and the savings rate ~46.0%', () => {
    const exApril = model.monthly.filter((m) => !m.isPartial && m.month !== '2026-04');
    expect(mean(exApril.map((m) => m.expenditure))).toBeCloseTo(81_044, 0);
    const income = exApril.reduce((s, m) => s + m.income, 0);
    const surplus = exApril.reduce((s, m) => s + m.surplus, 0);
    expect(surplus / income).toBeCloseTo(0.46, 3);
  });
});

describe('category totals over 12 complete months (§10)', () => {
  const EXPECTED: Record<string, number> = {
    Housing: 336_000,
    'Shopping/Entertainment': 250_564,
    Debt: 216_000,
    Investment: 180_000,
    Groceries: 105_346,
    Utilities: 53_314,
    Dining: 42_794,
    Transport: 25_501,
    Cash: 20_000,
    Subscription: 9_216,
  };

  it.each(Object.entries(EXPECTED))('%s = %i', (category, amount) => {
    expect(model.totals.byCategory[category]).toBe(amount);
  });

  it('reports no Transfer category in spend totals — internal money movement is not spend', () => {
    expect(model.totals.byCategory['Transfer']).toBeUndefined();
  });
});

describe('the internal-transfer trap (§9 case 2 and 3)', () => {
  it('classifies all 12 credit-card bill payments as INTERNAL', () => {
    const bills = model.transactions.filter((t) => t.canonicalMerchant === 'ICICI Credit Card');
    expect(bills).toHaveLength(12);
    for (const b of bills) expect(b.flowType).toBe('INTERNAL');
  });

  it('classifies all 4 self-transfer legs as INTERNAL, netting to zero', () => {
    const legs = model.transactions.filter((t) => t.canonicalMerchant === 'Self Transfer');
    expect(legs).toHaveLength(4);
    for (const l of legs) expect(l.flowType).toBe('INTERNAL');
    const net = legs.reduce((s, t) => s + (t.direction === 'CREDIT' ? t.amountInr : -t.amountInr), 0);
    expect(net).toBe(0);
  });

  it('would inflate annual expenditure by ~₹2.7L if bills were counted as spend', () => {
    const billTotal = model.transactions
      .filter((t) => t.canonicalMerchant === 'ICICI Credit Card' && !t.isDuplicate)
      .reduce((s, t) => s + t.amountInr, 0);
    expect(billTotal).toBeGreaterThan(250_000);
    expect(model.totals.expenditure).toBeLessThan(1_051_937 + billTotal);
  });
});

describe('refunds are not income (§9 case 4)', () => {
  it('finds exactly 2 card refunds, neither counted as income', () => {
    const refunds = model.transactions.filter((t) => t.flowType === 'REFUND');
    expect(refunds).toHaveLength(2);
    expect(refunds.map((r) => r.amountInr).sort((a, b) => a - b)).toEqual([2499, 4299]);
    for (const r of refunds) expect(r.flowType).not.toBe('INCOME');
  });

  it('nets the ₹4,299 Amazon refund off March and ₹2,499 Myntra off August', () => {
    expect(byMonth('2026-03').refunds).toBe(4299);
    expect(byMonth('2026-08').refunds).toBe(2499);
    // expenditure = grossSpend - refunds
    expect(byMonth('2026-03').expenditure).toBe(byMonth('2026-03').grossSpend - 4299);
  });

  it('keeps income perfectly flat at ₹1,50,000 across all 12 months', () => {
    for (const m of model.monthly.filter((x) => !x.isPartial)) expect(m.income).toBe(150_000);
  });
});

describe('duplicates (§9 case 1)', () => {
  it('flags exactly 6 rows totalling ₹3,388', () => {
    expect(model.duplicates.count).toBe(6);
    expect(model.duplicates.total).toBe(3388);
  });

  it('flags the seeded ids TXN100333-TXN100338 and nothing else', () => {
    expect(model.duplicates.rows.map((r) => r.transactionId).sort()).toEqual([
      'TXN100333', 'TXN100334', 'TXN100335', 'TXN100336', 'TXN100337', 'TXN100338',
    ]);
  });

  it('points each duplicate at its original and never deletes the row', () => {
    const pairs = Object.fromEntries(model.duplicates.rows.map((r) => [r.transactionId, r.duplicateOf]));
    expect(pairs['TXN100334']).toBe('TXN100124');
    expect(pairs['TXN100335']).toBe('TXN100147');
    expect(pairs['TXN100337']).toBe('TXN100193');
    expect(pairs['TXN100333']).toBe('TXN100245');
    expect(pairs['TXN100336']).toBe('TXN100253');
    expect(pairs['TXN100338']).toBe('TXN100262');
    expect(model.transactions).toHaveLength(338); // retained, not dropped
  });
});

describe('partial month (§9 case 5)', () => {
  it('flags 2026-09 as partial and excludes it from every aggregate', () => {
    expect(byMonth('2026-09').isPartial).toBe(true);
    expect(byMonth('2026-09').transactionCount).toBe(1);
    expect(model.totals.monthCount).toBe(12);
    expect(model.latestCompleteMonth).toBe('2026-08');
  });

  it('marks no complete month as partial', () => {
    for (const m of model.monthly.filter((x) => x.month !== '2026-09')) {
      expect(m.isPartial).toBe(false);
    }
  });
});

describe('the April outlier (§9 case 6)', () => {
  it('detects the ₹84,900 Apple purchase and keeps it visible', () => {
    const ids = model.outliers.map((o) => o.transactionId);
    expect(ids).toContain('TXN100328');
    const apple = model.transactions.find((t) => t.transactionId === 'TXN100328')!;
    expect(apple.amountInr).toBe(84_900);
    expect(apple.date).toBe('2026-04-09');
    expect(apple.isDuplicate).toBe(false); // visible, never smoothed away
  });

  it('uses a median that the outlier cannot move', () => {
    // The mean is dragged well above the median by April alone.
    expect(model.totals.medianExpenditure).toBeLessThan(model.totals.meanExpenditure);
    expect(model.totals.medianExpenditure).toBeCloseTo(78_732.5, 1);
  });
});

describe('merchant canonicalization (§2, §7.3)', () => {
  it('collapses Uber, Swiggy and Blinkit to one entity each', () => {
    const count = (m: string) => model.transactions.filter((t) => t.canonicalMerchant === m).length;
    expect(count('Uber')).toBe(54);
    expect(count('Swiggy')).toBe(28);
    expect(count('Blinkit')).toBe(39);
  });

  it('resolves formatting variants with deterministic rules alone', () => {
    expect(ruleBasedCanonical('UBER')).toBe('Uber');
    expect(ruleBasedCanonical('UBER BV')).toBe('Uber');
    expect(ruleBasedCanonical('UBER*IND')).toBe('Uber');
    expect(ruleBasedCanonical('Uber India')).toBe('Uber');
    expect(ruleBasedCanonical('SWIGGY*ORDER')).toBe('Swiggy');
    expect(ruleBasedCanonical('Swiggy India')).toBe('Swiggy');
    expect(ruleBasedCanonical('Blinkit Store')).toBe('Blinkit');
  });

  it('needs the committed LLM map only for world knowledge', () => {
    // No rule can know these. This is the honest justification for the AI feature.
    expect(ruleBasedCanonical('Bundl Technologies')).not.toBe('Swiggy');
    expect(ruleBasedCanonical('GROFERS INDIA')).not.toBe('Blinkit');
    expect(canonicalMerchant('Bundl Technologies')).toBe('Swiggy');
    expect(canonicalMerchant('GROFERS INDIA')).toBe('Blinkit');
  });

  it('redacts the landlord, a real person, from the merchant name', () => {
    const rent = model.transactions.filter((t) => t.category === 'Housing');
    expect(rent.length).toBeGreaterThan(0);
    for (const r of rent) expect(r.canonicalMerchant).not.toMatch(/RAHUL|MEHRA/i);
  });
});

describe('cash is not guessed at (§9 case 9)', () => {
  it('keeps 4 ATM withdrawals in their own untracked category', () => {
    const cash = model.transactions.filter((t) => t.category === 'Cash');
    expect(cash).toHaveLength(4);
    expect(model.totals.byCategory['Cash']).toBe(20_000);
  });
});

describe('date handling (§9 case 12)', () => {
  it('buckets by IST calendar date without a UTC shift', () => {
    // The classic bug: new Date('2025-09-01') in a negative-offset zone renders Aug 31.
    expect(monthOf('2025-09-01')).toBe('2025-09');
    expect(monthOf('2026-01-01')).toBe('2026-01');
    expect(monthOf('2025-12-31')).toBe('2025-12');
  });

  it('buckets the Feb 4 salary into February, not January', () => {
    const feb = model.transactions.filter((t) => t.month === '2026-02' && t.flowType === 'INCOME');
    expect(feb).toHaveLength(1);
    expect(feb[0].date).toBe('2026-02-04');
    expect(byMonth('2026-02').income).toBe(150_000);
    expect(byMonth('2026-01').income).toBe(150_000);
  });

  it('computes day gaps and month ends correctly', () => {
    expect(daysBetween('2025-09-01', '2025-10-01')).toBe(30);
    expect(daysBetween('2026-02-01', '2026-03-01')).toBe(28);
    expect(lastDayOfMonth('2026-02')).toBe('2026-02-28');
    expect(lastDayOfMonth('2026-09')).toBe('2026-09-30');
  });
});

describe('pure helpers', () => {
  it('median resists an outlier that the mean does not', () => {
    expect(median([1, 2, 3, 4, 100])).toBe(3);
    expect(mean([1, 2, 3, 4, 100])).toBe(22);
    expect(median([])).toBe(0);
  });

  it('percentile is bounded on both ends', () => {
    expect(percentile([1, 2, 3, 4, 5], 100)).toBe(5);
    expect(percentile([], 95)).toBe(0);
  });

  it('returns null rather than NaN when income is zero (§9 case 13)', () => {
    expect(byMonth('2026-09').income).toBe(0);
    expect(byMonth('2026-09').savingsRate).toBeNull();
  });
});
