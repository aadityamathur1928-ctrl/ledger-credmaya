import { describe, it, expect } from 'vitest';
import { parseCsv } from '@/lib/pipeline/parse';
import { buildModel } from '@/lib/finance/model';
import { dedupe } from '@/lib/pipeline/dedupe';
import { normalize } from '@/lib/pipeline/normalize';

const HEADER =
  'transaction_id,date,account,transaction_type,merchant,description,amount_inr,direction,category_hint';
const ROW = 'TXN1,2025-09-01,HDFC Savings,UPI,SWIGGY,Lunch,500,DEBIT,Dining';

describe('parse collects row errors instead of throwing (§11)', () => {
  it('rejects a negative amount but keeps the valid rows', () => {
    const { transactions, errors } = parseCsv(
      [HEADER, ROW, 'TXN2,2025-09-02,HDFC Savings,UPI,UBER,Ride,-100,DEBIT,Transport'].join('\n'),
    );
    expect(transactions).toHaveLength(1);
    expect(errors).toHaveLength(1);
    expect(errors[0].message).toMatch(/amount_inr/);
    expect(errors[0].rowNumber).toBe(3);
  });

  it('rejects a non-integer amount, a bad date and an unknown direction', () => {
    const { transactions, errors } = parseCsv(
      [
        HEADER,
        'A,2025-09-01,X,UPI,M,D,10.5,DEBIT,Dining',
        'B,01-09-2025,X,UPI,M,D,100,DEBIT,Dining',
        'C,2025-09-01,X,UPI,M,D,100,SIDEWAYS,Dining',
      ].join('\n'),
    );
    expect(transactions).toHaveLength(0);
    expect(errors).toHaveLength(3);
  });

  it('works without the optional category_hint column', () => {
    const { transactions, errors } = parseCsv(
      [
        HEADER.replace(',category_hint', ''),
        'TXN1,2025-09-01,HDFC Savings,UPI,SWIGGY,Lunch,500,DEBIT',
      ].join('\n'),
    );
    expect(errors).toHaveLength(0);
    expect(transactions).toHaveLength(1);
    expect(transactions[0].categoryHint).toBe('');
  });

  it('falls back to a merchant rule when the hint is missing', () => {
    const model = buildModel(
      [
        HEADER.replace(',category_hint', ''),
        'TXN1,2025-09-01,HDFC Savings,UPI,SWIGGY,Lunch,500,DEBIT',
        'TXN2,2025-09-02,HDFC Savings,UPI,UBER,Ride,200,DEBIT',
      ].join('\n'),
    );
    expect(model.transactions[0].category).toBe('Dining');
    expect(model.transactions[1].category).toBe('Transport');
  });
});

describe('the model is a pure function of the file it is given', () => {
  it('reproduces the golden aggregates from an uploaded copy of the dataset', async () => {
    const fs = await import('node:fs');
    const csv = fs.readFileSync('data/transactions.csv', 'utf8');
    const uploaded = buildModel(csv);
    const onDisk = buildModel();
    expect(uploaded.totals).toEqual(onDisk.totals);
    expect(uploaded.duplicates.count).toBe(6);
    expect(uploaded.recurring).toHaveLength(8);
  });

  it('handles a file with no complete months without dividing by zero', () => {
    const model = buildModel([HEADER, ROW].join('\n'));
    expect(model.transactions).toHaveLength(1);
    expect(model.totals.monthCount).toBe(0);
    expect(model.totals.savingsRate).toBeNull();
    expect(Number.isNaN(model.totals.meanExpenditure)).toBe(false);
    expect(model.insights).toEqual([]);
  });

  it('returns an empty model rather than throwing on a file with no valid rows', () => {
    const model = buildModel('a,b\n1,2');
    expect(model.transactions).toHaveLength(0);
    expect(model.monthly).toEqual([]);
    expect(model.totals.savingsRate).toBeNull();
  });
});

describe('dedupe flags rather than deletes', () => {
  it('keeps the first occurrence and flags the second', () => {
    const rows = normalize(
      parseCsv([HEADER, ROW, ROW.replace('TXN1', 'TXN2')].join('\n')).transactions,
    );
    const { rows: out, duplicateCount, duplicateTotal } = dedupe(rows);
    expect(out).toHaveLength(2); // nothing deleted
    expect(duplicateCount).toBe(1);
    expect(duplicateTotal).toBe(500);
    expect(out.find((r) => r.transactionId === 'TXN1')!.isDuplicate).toBe(false);
    expect(out.find((r) => r.transactionId === 'TXN2')!.duplicateOf).toBe('TXN1');
  });

  it('does not flag same-day charges that differ in amount or account', () => {
    const rows = normalize(
      parseCsv(
        [
          HEADER,
          ROW,
          ROW.replace('TXN1', 'TXN2').replace(',500,', ',501,'),
          ROW.replace('TXN1', 'TXN3').replace('HDFC Savings', 'ICICI Credit Card'),
        ].join('\n'),
      ).transactions,
    );
    expect(dedupe(rows).duplicateCount).toBe(0);
  });

  it('is order-independent', () => {
    const parsed = parseCsv([HEADER, ROW, ROW.replace('TXN1', 'TXN2')].join('\n')).transactions;
    const forward = dedupe(normalize(parsed));
    const backward = dedupe(normalize([...parsed].reverse()));
    expect(forward.duplicateCount).toBe(backward.duplicateCount);
    expect(
      forward.rows.find((r) => r.isDuplicate)!.transactionId,
    ).toBe(backward.rows.find((r) => r.isDuplicate)!.transactionId);
  });
});
