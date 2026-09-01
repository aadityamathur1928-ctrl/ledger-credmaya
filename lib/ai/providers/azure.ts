import type { CompletionRequest, ModelProvider } from '../provider';

/**
 * Azure OpenAI.
 *
 * Differs from standard OpenAI in three ways that matter:
 *   - the deployment name is in the URL path, not the request body
 *   - auth is an `api-key` header, not a bearer token
 *   - the api-version is a required query parameter
 *
 * Reasoning deployments (the GPT-5 family) additionally reject `temperature`, accepting
 * only the default. That is fine here: both steps are constrained by a Zod schema and an
 * instruction to restate rather than derive, so determinism comes from validation rather
 * than from sampling settings.
 */
export function azureProvider(
  apiKey: string,
  endpoint: string,
  deployment: string,
  apiVersion: string,
): ModelProvider {
  const base = endpoint.replace(/\/+$/, '');

  return {
    name: 'Azure OpenAI',
    model: deployment,
    async complete({ system, user, maxTokens }: CompletionRequest) {
      const res = await fetch(
        `${base}/openai/deployments/${encodeURIComponent(deployment)}/chat/completions?api-version=${encodeURIComponent(apiVersion)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'api-key': apiKey },
          body: JSON.stringify({
            messages: [
              ...(system ? [{ role: 'system', content: system }] : []),
              { role: 'user', content: user },
            ],
            // Reasoning tokens are billed against this budget and are spent before any
            // visible text, so the ceiling has to be generous or the reply arrives empty.
            max_completion_tokens: maxTokens,
          }),
        },
      );

      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        throw new Error(`Azure OpenAI request failed: ${res.status} ${detail.slice(0, 300)}`);
      }

      const json = await res.json();
      const choice = json?.choices?.[0];

      // Azure applies content filtering server-side; a filtered response is a refusal,
      // not a transport error, and must not look like an empty success.
      if (choice?.finish_reason === 'content_filter') {
        throw new Error('Azure OpenAI content filter blocked the response');
      }

      return String(choice?.message?.content ?? '').trim();
    },
  };
}
