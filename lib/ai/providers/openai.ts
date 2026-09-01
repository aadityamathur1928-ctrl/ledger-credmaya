import type { CompletionRequest, ModelProvider } from '../provider';

/**
 * OpenAI, via plain fetch rather than a fourth SDK dependency — the request shape is
 * small and stable, and this same adapter covers any OpenAI-compatible endpoint
 * (Groq, OpenRouter, Together) through OPENAI_BASE_URL.
 */
export function openaiProvider(apiKey: string, model: string): ModelProvider {
  const baseUrl = process.env.OPENAI_BASE_URL?.trim() || 'https://api.openai.com/v1';

  return {
    name: 'OpenAI',
    model,
    async complete({ system, user, maxTokens, temperature }: CompletionRequest) {
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          max_completion_tokens: maxTokens,
          temperature,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
        }),
      });

      if (!res.ok) {
        throw new Error(`OpenAI request failed: ${res.status} ${await res.text().catch(() => '')}`);
      }

      const json = await res.json();
      return String(json?.choices?.[0]?.message?.content ?? '').trim();
    },
  };
}
