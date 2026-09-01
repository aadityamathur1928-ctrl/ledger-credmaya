import type { Category, FlowType, NormalizedTransaction } from './types';
import type { PartiallyNormalized } from './normalize';

/**
 * Category + flow classification.
 *
 * category_hint is used as a hint and validated against our own taxonomy; when it is
 * absent or unrecognised we fall back to a merchant rule, so the pipeline does not
 * hard-depend on a column that a real bank feed will not have.
 */

const VALID: Record<string, Category> = {
  Housing: 'Housing',
  Debt: 'Debt',
  Investment: 'Investment',
  Groceries: 'Groceries',
  Dining: 'Dining',
  Transport: 'Transport',
  'Shopping/Entertainment': 'Shopping/Entertainment',
  Utilities: 'Utilities',
  Subscription: 'Subscription',
  Cash: 'Cash',
  Income: 'Income',
  Refund: 'Refund',
  Transfer: 'Transfer',
};

/** Merchant-based fallback, keyed on canonical merchant. */
const BY_MERCHANT: Record<string, Category> = {
  Uber: 'Transport',
  Swiggy: 'Dining',
  Zomato: 'Dining',
  Starbucks: 'Dining',
  'Cafe Coffee Day': 'Dining',
  Blinkit: 'Groceries',
  Dmart: 'Groceries',
  'Modern Bazaar': 'Groceries',
  Amazon: 'Shopping/Entertainment',
  Myntra: 'Shopping/Entertainment',
  Ajio: 'Shopping/Entertainment',
  Zara: 'Shopping/Entertainment',
  Nykaa: 'Shopping/Entertainment',
  Decathlon: 'Shopping/Entertainment',
  'Pvr Inox': 'Shopping/Entertainment',
  'PVR Inox': 'Shopping/Entertainment',
  'Apple India': 'Shopping/Entertainment',
  Apple: 'Shopping/Entertainment',
  Netflix: 'Subscription',
  Spotify: 'Subscription',
  Airtel: 'Utilities',
  BSES: 'Utilities',
  'Landlord (Rent)': 'Housing',
  'HDFC Bank Loan': 'Debt',
  'Zerodha Coin': 'Investment',
  'HDFC ATM': 'Cash',
  'ICICI Credit Card': 'Transfer',
  'Self Transfer': 'Transfer',
  'Acme Technologies': 'Income',
};

export function classifyCategory(t: PartiallyNormalized): Category {
  const hinted = VALID[t.categoryHint?.trim()];
  if (hinted) return hinted;
  const byMerchant = BY_MERCHANT[t.canonicalMerchant];
  if (byMerchant) return byMerchant;
  if (t.transactionType === 'ATM') return 'Cash';
  if (t.transactionType === 'Card Refund') return 'Refund';
  return 'Uncategorized';
}

/**
 * Flow classification. Exactly one flowType per transaction.
 *
 *   INCOME     CREDIT into Income                       -> income
 *   REFUND     CREDIT that is a refund                  -> negative spend in its category
 *   INTERNAL   card bill payments + self transfers      -> NOTHING. This is the whole trap:
 *              counting the 12 card bill payments as spend double-counts all 194 card txns.
 *   INVESTMENT the SIP                                  -> savings deployed, not expenditure
 *   SPEND      every other DEBIT                        -> expenditure
 */
export function classifyFlow(t: PartiallyNormalized, category: Category): FlowType {
  if (category === 'Transfer') return 'INTERNAL';
  if (t.direction === 'CREDIT') {
    if (category === 'Refund' || t.transactionType === 'Card Refund') return 'REFUND';
    if (category === 'Income') return 'INCOME';
    // An unexplained credit is not assumed to be income — that would fake an income spike.
    return 'REFUND';
  }
  if (category === 'Investment') return 'INVESTMENT';
  return 'SPEND';
}

export function classify(
  rows: (PartiallyNormalized & { isDuplicate: boolean; duplicateOf?: string })[],
): NormalizedTransaction[] {
  return rows.map((t) => {
    const category = classifyCategory(t);
    return { ...t, category, flowType: classifyFlow(t, category) };
  });
}
