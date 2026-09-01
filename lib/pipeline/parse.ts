import fs from 'node:fs';
import path from 'node:path';
import Papa from 'papaparse';
import { z } from 'zod';
import type { RawTransaction, RowError } from './types';

/**
 * Row schema. Two assertions matter and are deliberately strict:
 *   - amount_inr is a POSITIVE integer (the dataset never carries sign in the amount)
 *   - direction is exactly DEBIT or CREDIT
 * A file that violates either is not the file we think it is, so the row fails loudly.
 */
const RowSchema = z.object({
  transaction_id: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date must be YYYY-MM-DD'),
  account: z.string().min(1),
  transaction_type: z.string(),
  merchant: z.string().min(1),
  description: z.string(),
  amount_inr: z.coerce.number().int().positive('amount_inr must be a positive integer'),
  direction: z.enum(['DEBIT', 'CREDIT']),
  // Optional: the pipeline must still work on a file without this column.
  category_hint: z.string().optional().default(''),
});

export interface ParseResult {
  transactions: RawTransaction[];
  errors: RowError[];
}

/**
 * Parse a CSV string into validated rows.
 * Row-level errors are COLLECTED, not thrown: a bad row degrades one transaction,
 * not the whole application.
 */
export function parseCsv(csv: string): ParseResult {
  const parsed = Papa.parse<Record<string, string>>(csv.trim(), {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim(),
  });

  const transactions: RawTransaction[] = [];
  const errors: RowError[] = [];

  parsed.data.forEach((row, i) => {
    const result = RowSchema.safeParse(row);
    if (!result.success) {
      errors.push({
        rowNumber: i + 2, // +1 for zero-index, +1 for the header line
        message: result.error.issues.map((e) => `${e.path.join('.')}: ${e.message}`).join('; '),
        raw: row,
      });
      return;
    }
    const r = result.data;
    transactions.push({
      transactionId: r.transaction_id,
      date: r.date,
      account: r.account,
      transactionType: r.transaction_type,
      merchant: r.merchant,
      description: r.description,
      amountInr: r.amount_inr,
      direction: r.direction,
      categoryHint: r.category_hint,
    });
  });

  return { transactions, errors };
}

/** Reads the committed dataset. The only I/O in the pipeline. */
export function loadTransactionsFromDisk(
  file = path.join(process.cwd(), 'data', 'transactions.csv'),
): ParseResult {
  return parseCsv(fs.readFileSync(file, 'utf8'));
}
