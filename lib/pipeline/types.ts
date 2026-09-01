/**
 * Domain types for the deterministic core.
 *
 * Nothing in lib/finance/** may import React, Next, or the Anthropic SDK.
 * These types are the contract between the pipeline and the calculation layer.
 */

/** Our own taxonomy. `category_hint` in the CSV is a hint, not truth. */
export const CATEGORIES = [
  'Housing',
  'Debt',
  'Investment',
  'Groceries',
  'Dining',
  'Transport',
  'Shopping/Entertainment',
  'Utilities',
  'Subscription',
  'Cash',
  'Income',
  'Refund',
  'Transfer',
  'Uncategorized',
] as const;

export type Category = (typeof CATEGORIES)[number];

/**
 * What a transaction *does* to net worth. Exactly one per row.
 * This is computed first; every metric depends on it.
 */
export type FlowType =
  | 'INCOME'
  | 'SPEND'
  | 'REFUND'
  | 'INTERNAL'
  | 'INVESTMENT';

export type Direction = 'DEBIT' | 'CREDIT';

/** A row as it appears in the CSV, after Zod validation. Untouched values. */
export interface RawTransaction {
  transactionId: string;
  /** 'YYYY-MM-DD'. Kept as a string on purpose — see normalize.ts. */
  date: string;
  account: string;
  transactionType: string;
  merchant: string;
  description: string;
  /** Always a positive integer. Sign is carried by `direction`. */
  amountInr: number;
  direction: Direction;
  categoryHint: string;
}

/** The single shape every calculation function consumes. */
export interface NormalizedTransaction extends RawTransaction {
  /** Merchant collapsed to one real-world entity, e.g. 'Bundl Technologies' -> 'Swiggy'. */
  canonicalMerchant: string;
  /** 'YYYY-MM' calendar bucket, derived from the date string, never from a Date object. */
  month: string;
  category: Category;
  flowType: FlowType;
  /** Signed for display/debugging only. Metrics use amountInr + flowType. */
  signedAmount: number;
  /** Flagged, never deleted. Excluded from aggregates; surfaced in the UI. */
  isDuplicate: boolean;
  /** transactionId of the row this one duplicates. */
  duplicateOf?: string;
}

/** A row that failed validation. Collected, not thrown — one bad row must not kill the app. */
export interface RowError {
  rowNumber: number;
  message: string;
  raw: unknown;
}
