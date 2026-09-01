/**
 * Model provider abstraction.
 *
 * The application needs exactly one capability from a model: given a system prompt and
 * a user prompt, return text. Both LLM steps (plan, narrate) are that shape.
 *
 * Keeping the surface this small is what makes the provider swappable — and it is only
 * this small because the deterministic core does all the arithmetic. Nothing under
 * lib/finance/ knows a model exists.
 */

export interface CompletionRequest {
  system: string;
  user: string;
  maxTokens: number;
  /** Always 0 here — both steps are structured, not creative. */
  temperature: number;
}

export interface ModelProvider {
  /** Shown in the UI so the user can see which model answered. */
  readonly name: string;
  readonly model: string;
  complete(req: CompletionRequest): Promise<string>;
}

export class LlmUnavailableError extends Error {}

/**
 * Provider selection, in priority order. The first configured key wins.
 *
 * Adding a provider means adding a case here and a file next to it. No other part of
 * the application changes.
 */
export type ProviderId = 'azure' | 'gemini' | 'anthropic' | 'openai';

interface ProviderSpec {
  id: ProviderId;
  envVar: string;
  label: string;
}

export const PROVIDERS: ProviderSpec[] = [
  { id: 'azure', envVar: 'AZURE_OPENAI_API_KEY', label: 'Azure OpenAI' },
  { id: 'gemini', envVar: 'GEMINI_API_KEY', label: 'Google Gemini' },
  { id: 'anthropic', envVar: 'ANTHROPIC_API_KEY', label: 'Anthropic Claude' },
  { id: 'openai', envVar: 'OPENAI_API_KEY', label: 'OpenAI' },
];

/** Which provider is configured, if any. Used by the UI to degrade honestly. */
export function configuredProvider(): ProviderSpec | null {
  return PROVIDERS.find((p) => Boolean(process.env[p.envVar]?.trim())) ?? null;
}

export function isLlmConfigured(): boolean {
  return configuredProvider() !== null;
}
