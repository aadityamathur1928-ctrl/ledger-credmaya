import { configuredProvider, LlmUnavailableError } from './provider';
import { geminiProvider } from './providers/gemini';
import { anthropicProvider } from './providers/anthropic';
import { openaiProvider } from './providers/openai';
import { azureProvider } from './providers/azure';

/**
 * Minimal provider access for offline scripts, so `scripts/` does not depend on the
 * runtime client's retry-and-validate machinery.
 */
const SCRIPT_MODEL: Record<string, string> = {
  azure: '',
  gemini: 'gemini-3.6-flash',
  anthropic: 'claude-haiku-4-5',
  openai: 'gpt-4o-mini',
};

export async function requestRaw(prompt: string): Promise<string> {
  const spec = configuredProvider();
  if (!spec) throw new LlmUnavailableError('Set GEMINI_API_KEY, ANTHROPIC_API_KEY or OPENAI_API_KEY');

  const apiKey = process.env[spec.envVar]!.trim();
  const model = process.env.LLM_MODEL?.trim() || SCRIPT_MODEL[spec.id];
  const req = { system: '', user: prompt, maxTokens: 3000, temperature: 0 };

  switch (spec.id) {
    case 'azure':
      return azureProvider(
        apiKey,
        process.env.AZURE_OPENAI_ENDPOINT?.trim() ?? '',
        process.env.AZURE_OPENAI_DEPLOYMENT?.trim() ?? '',
        process.env.AZURE_OPENAI_API_VERSION?.trim() || '2025-03-01-preview',
      ).complete(req);
    case 'gemini': return geminiProvider(apiKey, model).complete(req);
    case 'anthropic': return anthropicProvider(apiKey, model).complete(req);
    case 'openai': return openaiProvider(apiKey, model).complete(req);
  }
}
