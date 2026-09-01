import type { PartiallyNormalized } from './normalize';

/**
 * Duplicate detection.
 *
 * Rule: identical date + raw merchant + amount + account + direction.
 * The FIRST occurrence (by transaction id) is kept; later ones are flagged.
 *
 * Flagged, never deleted. Two identical same-day charges are sometimes legitimate
 * (two Uber rides, same fare, same day), so the user confirms — which is why these
 * surface in the UI as a review card rather than vanishing from the totals.
 */

export interface DedupeResult<T> {
  rows: (T & { isDuplicate: boolean; duplicateOf?: string })[];
  duplicateCount: number;
  duplicateTotal: number;
}

function key(t: PartiallyNormalized): string {
  return [t.date, t.merchant.trim().toUpperCase(), t.amountInr, t.account, t.direction].join('|');
}

export function dedupe(rows: PartiallyNormalized[]): DedupeResult<PartiallyNormalized> {
  // Sort a copy by id so "first occurrence" is stable regardless of input order.
  const order = [...rows].sort((a, b) => a.transactionId.localeCompare(b.transactionId));
  const seen = new Map<string, string>();
  const flags = new Map<string, string>(); // duplicate id -> original id

  for (const t of order) {
    const k = key(t);
    const original = seen.get(k);
    if (original) flags.set(t.transactionId, original);
    else seen.set(k, t.transactionId);
  }

  const out = rows.map((t) => {
    const duplicateOf = flags.get(t.transactionId);
    return duplicateOf ? { ...t, isDuplicate: true, duplicateOf } : { ...t, isDuplicate: false };
  });

  const dups = out.filter((t) => t.isDuplicate);
  return {
    rows: out,
    duplicateCount: dups.length,
    duplicateTotal: dups.reduce((s, t) => s + t.amountInr, 0),
  };
}
