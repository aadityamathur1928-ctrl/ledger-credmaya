import Anthropic from '@anthropic-ai/sdk';
import type { CompletionRequest, ModelProvider } from '../provider';

/** Anthropic Claude. */
export function anthropicProvider(apiKey: string, model: string): ModelProvider {
  const client = new Anthropic({ apiKey });

  return {
    name: 'Anthropic Claude',
    model,
    async complete({ system, user, maxTokens, temperature }: CompletionRequest) {
      const res = await client.messages.create({
        model,
        max_tokens: maxTokens,
        temperature,
        system,
        messages: [{ role: 'user', content: user }],
      });
      return res.content
        .filter((b) => b.type === 'text')
        .map((b) => b.text)
        .join('')
        .trim();
    },
  };
}
