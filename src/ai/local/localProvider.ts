/** Tier-2: the on-device model. Returns a `GeminiRound`, the same shape the cloud model returns. */
import type { GeminiRound } from '../toolLoop';
import { buildLocalMessages, type LocalExample, type LocalPromptContext } from './localPrompt';
import { buildLocalSchema, matchesSchema, type JsonSchema } from './toolJsonSchema';
import { completeWithLocalLlm, type Complete } from './llmClient';

export const LOCAL_MODEL = 'llm-qwen35-4b';
const MAX_TOKENS = 256;

/** Anything that is not exactly one call allowed by the schema yields no parts, so it can never become a card. */
export function parseLocalReply(raw: string | undefined, schema: JsonSchema): GeminiRound {
  const empty: GeminiRound = { parts: [], model: LOCAL_MODEL };
  if (!raw) return empty;
  let value: unknown;
  try {
    value = JSON.parse(raw.trim());
  } catch {
    return empty;
  }
  if (!matchesSchema(value, schema)) return empty;
  const { tool, args } = value as { tool: string; args?: Record<string, unknown> };
  return tool === 'none' ? empty : { parts: [{ functionCall: { name: tool, args: args ?? {} } }], model: LOCAL_MODEL };
}

export async function generateLocalRound(
  request: { text: string; tools: readonly string[]; context: LocalPromptContext; examples: readonly LocalExample[] },
  signal: AbortSignal,
  complete: Complete = completeWithLocalLlm,
): Promise<GeminiRound> {
  const schema = buildLocalSchema(request.tools);
  const messages = buildLocalMessages(request.text, request.tools, request.context, request.examples);
  const raw = await complete({ messages, jsonSchema: schema, maxTokens: MAX_TOKENS, packId: LOCAL_MODEL }, signal);
  signal.throwIfAborted();
  return parseLocalReply(raw, schema);
}
