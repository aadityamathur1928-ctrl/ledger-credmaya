import { ModelOutputSchema, type ModelOutput } from './schema';
import {
  configuredProvider,
  isLlmConfigured,
  LlmUnavailableError,
  type ModelProvider,
} from './provider';
import { geminiProvider } from './providers/gemini';
import { anthropicProvider } from './providers/anthropic';
import { openaiProvider } from './providers/openai';
import { azureProvider } from './providers/azure';

/**
 * The only place a model is called at runtime.
 *
 * Everything here is provider-agnostic: validation, retry and graceful failure are the
 * same regardless of who serves the tokens. Swapping providers cannot change a number
 * on screen, because the provider never produces one.
 */

/**
 * Default models per provider. Both steps are small and structured — a short JSON
 * object and two sentences — so a fast, cheap model is the right choice, not a
 * frontier one. Overridable by env var for the interview/demo.
 */
const DEFAULT_MODEL: Record<string, string> = {
  // Azure names a *deployment*, not a model, so it comes from the environment.
  azure: '',
  gemini: 'gemini-3.6-flash',
  anthropic: 'claude-opus-5',
  openai: 'gpt-4o-mini',
};

/**
 * Token budgets.
 *
 * Current Gemini flash models spend thinking tokens before emitting any text — a
 * one-word reply cost 81 of them in testing. The budget has to cover that, or the
 * response is truncated to empty and every request fails validation. These are
 * ceilings, not targets: the plan is a short JSON object and the narration is two
 * sentences, so a normal call uses a fraction of this.
 */
const PLAN_MAX_TOKENS = 4000;
const NARRATE_MAX_TOKENS = 2000;

export { LlmUnavailableError, isLlmConfigured };

function buildProvider(): ModelProvider {
  const spec = configuredProvider();
  if (!spec) {
    throw new LlmUnavailableError('No model provider is configured');
  }

  const apiKey = process.env[spec.envVar]!.trim();
  const model = process.env.LLM_MODEL?.trim() || DEFAULT_MODEL[spec.id];

  switch (spec.id) {
    case 'azure': {
      const endpoint = process.env.AZURE_OPENAI_ENDPOINT?.trim();
      const deployment = process.env.AZURE_OPENAI_DEPLOYMENT?.trim();
      if (!endpoint || !deployment) {
        throw new LlmUnavailableError(
          'Azure needs AZURE_OPENAI_ENDPOINT and AZURE_OPENAI_DEPLOYMENT alongside the key',
        );
      }
      return azureProvider(
        apiKey,
        endpoint,
        deployment,
        process.env.AZURE_OPENAI_API_VERSION?.trim() || '2025-03-01-preview',
      );
    }
    case 'gemini':
      return geminiProvider(apiKey, model);
    case 'anthropic':
      return anthropicProvider(apiKey, model);
    case 'openai':
      return openaiProvider(apiKey, model);
  }
}

/** Which model answered, for display. Never throws. */
export function activeModelLabel(): string | null {
  const spec = configuredProvider();
  if (!spec) return null;
  const model =
    spec.id === 'azure'
      ? (process.env.AZURE_OPENAI_DEPLOYMENT?.trim() ?? 'deployment')
      : process.env.LLM_MODEL?.trim() || DEFAULT_MODEL[spec.id];
  return `${spec.label} · ${model}`;
}

/** Strips a markdown fence if the model added one, then isolates the JSON object. */
function extractJson(text: string): string {
  const t = text
    .replace(/^\s*```(?:json)?/i, '')
    .replace(/```\s*$/, '')
    .trim();
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  return start >= 0 && end > start ? t.slice(start, end + 1) : t;
}

function safeJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

export interface PlanAttempt {
  output: ModelOutput;
  /** How many model calls it took. Tracked as the feature's primary quality metric. */
  attempts: number;
}

/**
 * Asks the model for a QueryPlan and validates it with Zod.
 *
 * On a validation failure the error is appended and the call is retried ONCE. A second
 * failure throws, so the route degrades gracefully rather than rendering an unvalidated
 * model response. This is the same contract for every provider.
 */
export async function requestPlan(system: string, user: string): Promise<PlanAttempt> {
  const provider = buildProvider();
  let lastError = '';

  for (let attempt = 1; attempt <= 2; attempt++) {
    const text = await provider.complete({
      system,
      user:
        attempt === 1
          ? user
          : `${user}\n\nYour previous response failed validation with: ${lastError}\nReturn only a valid JSON object.`,
      maxTokens: PLAN_MAX_TOKENS,
      temperature: 0,
    });

    const parsed = ModelOutputSchema.safeParse(safeJson(extractJson(text)));
    if (parsed.success) return { output: parsed.data, attempts: attempt };
    lastError = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
  }

  throw new Error(`Plan validation failed twice: ${lastError}`);
}

/**
 * Narrates a computed result, given only numbers.
 * A failure here is non-fatal: the caller renders the figures without the sentence.
 */
export async function narrate(system: string, user: string): Promise<string> {
  return buildProvider().complete({ system, user, maxTokens: NARRATE_MAX_TOKENS, temperature: 0 });
}
