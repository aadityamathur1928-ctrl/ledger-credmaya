import Anthropic from '@anthropic-ai/sdk';
import { ModelOutputSchema, type ModelOutput } from './schema';

/**
 * The only place an LLM is called at runtime, wrapped so the rest of the app
 * never touches the SDK.
 */

/**
 * Both steps are small, latency-sensitive and structured, so they run at temperature 0
 * with a small max_tokens — the plan output is a short JSON object and the narration is
 * two sentences.
 */
const PLAN_MODEL = 'claude-opus-5';
const NARRATE_MODEL = 'claude-opus-5';

export class LlmUnavailableError extends Error {}

function client(): Anthropic {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new LlmUnavailableError('ANTHROPIC_API_KEY is not configured');
  return new Anthropic({ apiKey });
}

function textOf(res: Anthropic.Message): string {
  return res.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
}

/** Strips a markdown fence if the model added one, then isolates the JSON object. */
function extractJson(text: string): string {
  const t = text.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  return start >= 0 && end > start ? t.slice(start, end + 1) : t;
}

export interface PlanAttempt {
  output: ModelOutput;
  /** How many model calls it took. Tracked as the feature's primary quality metric. */
  attempts: number;
}

/**
 * Asks the model for a QueryPlan and validates it with Zod.
 * On a validation failure the error is appended and the call is retried ONCE.
 * A second failure throws — the route degrades gracefully rather than rendering
 * an unvalidated model response.
 */
export async function requestPlan(system: string, user: string): Promise<PlanAttempt> {
  const anthropic = client();
  let lastError = '';

  for (let attempt = 1; attempt <= 2; attempt++) {
    const res = await anthropic.messages.create({
      model: PLAN_MODEL,
      max_tokens: 400,
      temperature: 0,
      system,
      messages: [
        {
          role: 'user',
          content: attempt === 1
            ? user
            : `${user}\n\nYour previous response failed validation with: ${lastError}\nReturn only a valid JSON object.`,
        },
      ],
    });

    const parsed = ModelOutputSchema.safeParse(safeJson(extractJson(textOf(res))));
    if (parsed.success) return { output: parsed.data, attempts: attempt };
    lastError = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
  }

  throw new Error(`Plan validation failed twice: ${lastError}`);
}

function safeJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

/**
 * Narrates a computed result. Given only numbers.
 * A failure here is non-fatal: the caller falls back to rendering the figures alone.
 */
export async function narrate(system: string, user: string): Promise<string> {
  const res = await client().messages.create({
    model: NARRATE_MODEL,
    max_tokens: 200,
    temperature: 0,
    system,
    messages: [{ role: 'user', content: user }],
  });
  return textOf(res);
}

export function isLlmConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}
