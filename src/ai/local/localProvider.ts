/** Tier-2: the on-device model as a strict JSON extractor. Nothing it returns is shown before it matches the schema. */
import { EXTRA_ACTION } from '../router/commandPatterns';
import { inquiryReply, missingName } from '../router/inquiry';
import { hasSecondCommand } from '../router/multiIntent';
import { normalizeEgyptian } from '../egyptian/normalize';
import type { GeminiRound } from '../toolLoop';
import { clarifyIsReal } from './localClarify';
import { buildEnvelopeSchema, kindsFor, parseEnvelope, type EnvelopeKind, type LocalEnvelope } from './localEnvelope';
import { LocalLlmError } from './localErrors';
import { buildLocalMessages, type LocalExample, type LocalPromptContext } from './localPrompt';
import { readWhen } from './localWhen';
import { matchesSchema, type JsonSchema } from './toolJsonSchema';
import { completeWithLocalLlm, LOCAL_SAMPLING, type Complete } from './llmClient';

export const LOCAL_MODEL = 'llm-qwen35-4b';
/** Room for a few items with every detail; the prompt budget in `localPrompt.ts` leaves this much free. */
const MAX_TOKENS = 384;

/** `declined`: a valid envelope with nothing to run. No envelope: both tries were malformed, empty or cut off. */
export type LocalRound = GeminiRound & { declined?: boolean; envelope?: LocalEnvelope };

/** One bare `{tool,args}` call, the shape the model benchmark in `scripts/ai-gate` compares. */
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

/** A shorter second prompt can fix a bad reply or a refused long prompt, but not a dead engine. */
const RETRY_CODES = new Set(['invalid_json', 'context_length', 'http', 'http_400']);

export async function generateLocalRound(
  request: { text: string; tools: readonly string[]; context: LocalPromptContext; examples: readonly LocalExample[] },
  signal: AbortSignal,
  complete: Complete = completeWithLocalLlm,
): Promise<LocalRound> {
  const { text, tools, context } = request;
  const several = hasSecondCommand(text) || EXTRA_ACTION.test(normalizeEgyptian(text));

  const attempt = async (kinds: readonly EnvelopeKind[], compact: boolean): Promise<LocalEnvelope | undefined> => {
    const jsonSchema = buildEnvelopeSchema(tools, kinds, { settings: context.settings, text, maxCalls: several ? 2 : 1 });
    const messages = buildLocalMessages(text, tools, context, request.examples, { kinds, compact });
    const raw = await complete({ messages, jsonSchema, maxTokens: MAX_TOKENS, packId: LOCAL_MODEL, ...LOCAL_SAMPLING }, signal);
    signal.throwIfAborted();
    return parseEnvelope(raw, jsonSchema);
  };

  const kinds = kindsFor(tools, context.certain);
  const titles = context.items?.map(({ title }) => title);
  const isNeedless = (reply: LocalEnvelope | undefined) => reply?.kind === 'clarify'
    && !clarifyIsReal(reply, text, readWhen(text, context, context.nowMs), titles);
  let envelope: LocalEnvelope | undefined;
  try {
    envelope = await attempt(kinds, false);
  } catch (error) {
    signal.throwIfAborted();
    if (!(error instanceof LocalLlmError && RETRY_CODES.has(error.code))) throw error;
  }
  const needless = isNeedless(envelope);
  if (!envelope || needless) {
    envelope = await attempt(needless ? kinds.filter((kind) => kind !== 'clarify') : kinds, true).catch((error: unknown) => {
      if (error instanceof LocalLlmError && error.code === 'invalid_json') return undefined;
      throw error;
    });
    if (isNeedless(envelope)) envelope = undefined;
  }
  if (!envelope) return { parts: [], model: LOCAL_MODEL };
  if (envelope.kind !== 'execute') return { parts: [], model: LOCAL_MODEL, declined: true, envelope };
  // A question about the app never becomes a call, whatever the model picked.
  if (inquiryReply(text) || missingName(text)) return { parts: [], model: LOCAL_MODEL, declined: true };
  return { parts: envelope.calls.map(({ tool, args }) => ({ functionCall: { name: tool, args } })), model: LOCAL_MODEL, envelope };
}
