import { describe, it, expect } from 'vitest';
import { buildModel } from '@/lib/finance/model';
import { detectRecurring, fixedMonthlyCommitment } from '@/lib/finance/recurring';

const model = buildModel();
const streams = model.recurring;
const find = (m: string) => streams.find((s) => s.merchant === m);

describe('recurring detection (§5.4)', () => {
  it('finds exactly 8 streams', () => {
    expect(streams).toHaveLength(8);
  });

  it('finds the expected 8 and nothing else', () => {
    expect(streams.map((s) => s.merchant).sort()).toEqual([
      'Airtel', 'BSES', 'HDFC Bank Loan', 'ICICI Credit Card',
      'Landlord (Rent)', 'Netflix', 'Spotify', 'Zerodha Coin',
    ]);
  });

  it('classifies the fixed-price streams as fixed, at the right amounts', () => {
    const fixed: Array<[string, number]> = [
      ['Netflix', 649], ['Spotify', 119], ['Airtel', 1499],
      ['Landlord (Rent)', 28000], ['HDFC Bank Loan', 18000], ['Zerodha Coin', 15000],
    ];
    for (const [merchant, amount] of fixed) {
      const s = find(merchant)!;
      expect(s, merchant).toBeDefined();
      expect(s.stability, merchant).toBe('fixed');
      expect(s.medianAmount, merchant).toBe(amount);
      expect(s.cadence, merchant).toBe('monthly');
      expect(s.occurrences, merchant).toBe(12);
    }
  });

  it('classifies fluctuating streams as variable and reports their range', () => {
    const bses = find('BSES')!;
    expect(bses.stability).toBe('variable');
    expect(bses.minAmount).toBe(2209);
    expect(bses.maxAmount).toBe(3769);

    const card = find('ICICI Credit Card')!;
    expect(card.stability).toBe('variable');
    expect(card.minAmount).toBe(19654);
    expect(card.maxAmount).toBe(25019);
  });

  it('presents the card bill as an internal transfer, not a cost', () => {
    expect(find('ICICI Credit Card')!.isInternalTransfer).toBe(true);
    for (const s of streams.filter((x) => x.merchant !== 'ICICI Credit Card')) {
      expect(s.isInternalTransfer, s.merchant).toBe(false);
    }
  });

  it('annualises each stream and projects the next occurrence', () => {
    const netflix = find('Netflix')!;
    expect(netflix.annualisedCost).toBe(649 * 12);
    expect(netflix.nextExpected > netflix.lastSeen).toBe(true);
    expect(netflix.nextExpected).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('reports subscriptions at ₹768/mo = ₹9,216/yr', () => {
    const subs = streams.filter((s) => s.category === 'Subscription');
    expect(subs.reduce((s, x) => s + x.medianAmount, 0)).toBe(768);
    expect(subs.reduce((s, x) => s + x.annualisedCost, 0)).toBe(9216);
  });

  it('sums fixed monthly commitments to ₹63,267 = 42.2% of income', () => {
    const fixed = fixedMonthlyCommitment(streams);
    expect(fixed).toBe(28000 + 18000 + 15000 + 1499 + 649 + 119); // 63,267
    expect(fixed / 150_000).toBeCloseTo(0.422, 3);
  });
});

describe('recurring detection is robust, not curve-fitted', () => {
  it('rejects a series that is too short', () => {
    const two = model.transactions.filter((t) => t.canonicalMerchant === 'Netflix').slice(0, 2);
    expect(detectRecurring(two)).toHaveLength(0);
  });

  it('rejects a series with erratic gaps even at a stable amount', () => {
    const base = model.transactions.find((t) => t.canonicalMerchant === 'Netflix')!;
    const erratic = ['2025-09-01', '2025-09-04', '2025-12-20', '2026-05-02'].map((date, i) => ({
      ...base, transactionId: `X${i}`, date, month: date.slice(0, 7),
    }));
    expect(detectRecurring(erratic)).toHaveLength(0);
  });

  it('does not count a flagged duplicate as an extra occurrence', () => {
    for (const s of streams) {
      expect(s.occurrences, s.merchant).toBeLessThanOrEqual(12);
    }
  });

  it('rejects three coincidental monthly purchases at varying prices', () => {
    // Three Decathlon purchases ~28 days apart is a coincidence, not a commitment.
    const decathlon = model.transactions.filter((t) => t.canonicalMerchant === 'Decathlon');
    expect(decathlon.length).toBeGreaterThanOrEqual(3);
    expect(streams.find((s) => s.merchant === 'Decathlon')).toBeUndefined();
  });
});

describe('the observed total behind the double-counting claim', () => {
  it('sums the 12 card bill payments to ₹2,72,312', () => {
    const card = streams.find((s) => s.merchant === 'ICICI Credit Card')!;
    expect(card.observedTotal).toBe(272_312);
    // This is the figure the Commitments screen and the README both quote — the actual
    // sum of the payments, not medianAmount × occurrences, which would be ₹2,69,760.
    expect(card.observedTotal).not.toBe(card.medianAmount * card.occurrences);
  });

  it('reports observedTotal for every stream', () => {
    for (const s of streams) {
      expect(s.observedTotal, s.merchant).toBeGreaterThan(0);
    }
  });
});
