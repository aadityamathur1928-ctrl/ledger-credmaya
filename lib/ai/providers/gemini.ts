import { GoogleGenAI } from '@google/genai';
import type { CompletionRequest, ModelProvider } from '../provider';

/**
 * Google Gemini. The default because it has a genuinely free API tier, so the deployed
 * app can demonstrate the AI feature without a billing account attached.
 */
export function geminiProvider(apiKey: string, model: string): ModelProvider {
  const client = new GoogleGenAI({ apiKey });

  return {
    name: 'Google Gemini',
    model,
    async complete({ system, user, maxTokens, temperature }: CompletionRequest) {
      const res = await client.models.generateContent({
        model,
        contents: user,
        config: {
          systemInstruction: system,
          temperature,
          maxOutputTokens: maxTokens,
        },
      });
      return (res.text ?? '').trim();
    },
  };
}
