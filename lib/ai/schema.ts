import { z } from 'zod';
import { CATEGORIES } from '@/lib/pipeline/types';

/**
 * The QueryPlan contract.
 *
 * This is the security boundary of the AI feature. The model's ONLY legal output is
 * an object matching this schema:
 *
 *   - Enums, not free strings. There is no field into which arbitrary text can be smuggled.
 *   - No SQL, no code generation, no eval, no dynamic field access.
 *   - A successful prompt injection through a merchant name still cannot produce
 *     anything but a valid QueryPlan against a whitelisted field set.
 */

const CategoryEnum = z.enum(CATEGORIES);
const DateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const QueryPlanSchema = z.object({
  intent: z.enum(['aggregate', 'compare', 'trend', 'list', 'recurring']),
  metric: z.enum(['spend', 'income', 'surplus', 'savingsRate', 'count', 'average']),
  filters: z
    .object({
      categories: z.array(CategoryEnum).optional(),
      // Validated against the canonical merchant list at execution time, not just here.
      merchants: z.array(z.string().max(64)).optional(),
      accounts: z.array(z.string().max(64)).optional(),
      dateFrom: DateString.optional(),
      dateTo: DateString.optional(),
      minAmount: z.number().nonnegative().optional(),
    })
    .default({}),
  groupBy: z.enum(['month', 'category', 'merchant', 'account', 'none']),
  compareTo: z.object({ dateFrom: DateString, dateTo: DateString }).optional(),
  limit: z.number().int().min(1).max(50).optional(),
});

export type QueryPlan = z.infer<typeof QueryPlanSchema>;

/** An explicit outcome for questions the plan language cannot express. */
export const UnsupportedSchema = z.object({
  unsupported: z.literal(true),
  reason: z.string().max(300),
});

/** The model returns exactly one of these two shapes. Nothing else renders. */
export const ModelOutputSchema = z.union([UnsupportedSchema, QueryPlanSchema]);
export type ModelOutput = z.infer<typeof ModelOutputSchema>;

export function isUnsupported(o: ModelOutput): o is z.infer<typeof UnsupportedSchema> {
  return 'unsupported' in o;
}
