/** Tier-2: the on-device model. Returns a `GeminiRound`, the same shape the cloud model returns. */
import { inquiryReply, missingName } from '../router/inquiry';
import type { GeminiRound } from '../toolLoop';
import { buildLocalMessages, type LocalExample, type LocalPromptContext } from './localPrompt';
import { buildLocalSchema, matchesSchema, type JsonSchema } from './toolJsonSchema';
import { completeWithLocalLlm, TOOL_SAMPLING, type Complete } from './llmClient';

export const LOCAL_MODEL = 'llm-qwen35-4b';
/** Room for a few items with every detail; the prompt budget in `localPrompt.ts` leaves this much free. */
const MAX_TOKENS = 384;

/** `declined` is a literal `none`. Cut-off or malformed output is not: it may have been a command. */
export type LocalRound = GeminiRound & { declined?: boolean };

/** Anything that is not exactly one call allowed by the schema yields no parts, so it can never become a card. */
export function parseLocalReply(raw: string | undefined, schema: JsonSchema): LocalRound {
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
  return tool === 'none' ? { ...empty, declined: true } : { parts: [{ functionCall: { name: tool, args: args ?? {} } }], model: LOCAL_MODEL };
}

export async function generateLocalRound(
  request: { text: string; tools: readonly string[]; context: LocalPromptContext; examples: readonly LocalExample[] },
  signal: AbortSignal,
  complete: Complete = completeWithLocalLlm,
): Promise<LocalRound> {
  const schema = buildLocalSchema(request.tools, {
    settings: request.context.settings, text: request.text, certain: request.context.certain,
  });
  const messages = buildLocalMessages(request.text, request.tools, request.context, request.examples);
  const raw = await complete({ messages, jsonSchema: schema, maxTokens: MAX_TOKENS, packId: LOCAL_MODEL, ...TOOL_SAMPLING }, signal);
  signal.throwIfAborted();
  const round = parseLocalReply(raw, schema);
  if (round.parts[0]?.functionCall && (inquiryReply(request.text) || missingName(request.text))) {
    return { parts: [], model: LOCAL_MODEL, declined: true };
  }
  return round;
}
