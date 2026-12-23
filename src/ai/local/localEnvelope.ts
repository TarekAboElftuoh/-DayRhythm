/**
 * The only thing the on-device model may say: one JSON envelope. It picks an intent and extracts details; every
 * Arabic word the user reads comes from code. The grammar enforces the shape, and `parseEnvelope` checks it again.
 */
import { HELP_TOPICS, type HelpTopic } from './appHelpKb';
import { entitiesFor, MISSING, type Clarify } from './localClarify';
import type { LocalExample } from './localPrompt';
import { buildLocalSchema, matchesSchema, type JsonSchema, type SchemaOptions } from './toolJsonSchema';

export const KINDS = ['execute', 'clarify', 'read_data', 'app_help', 'greeting', 'needs_web', 'unsupported'] as const;
export type EnvelopeKind = typeof KINDS[number];
export const SCOPES = ['today', 'tomorrow', 'tasks', 'habits', 'meds', 'water', 'prayers', 'focus', 'schedule'] as const;
export type ReadScope = typeof SCOPES[number];
export interface LocalCall { tool: string; args: Record<string, unknown> }

export type LocalEnvelope =
  | { kind: 'execute'; calls: LocalCall[] }
  | ({ kind: 'clarify' } & Clarify)
  | { kind: 'read_data'; scope: ReadScope }
  | { kind: 'app_help'; topic: HelpTopic }
  | { kind: 'greeting' | 'needs_web' | 'unsupported' };

/** A clear command is run or completed, never chatted about. Without tools (advice, negation) nothing can be run. */
export function kindsFor(tools: readonly string[], certain = false): EnvelopeKind[] {
  if (!tools.length) return KINDS.filter((kind) => kind !== 'execute' && kind !== 'clarify');
  const allowed: EnvelopeKind[] = certain ? ['execute', 'clarify'] : [...KINDS];
  return entitiesFor(tools).length ? allowed : allowed.filter((kind) => kind !== 'clarify');
}

const option = (kind: EnvelopeKind, fields: Record<string, JsonSchema> = {}): JsonSchema => ({
  type: 'object',
  properties: { kind: { type: 'string', const: kind }, ...fields },
  required: ['kind', ...Object.keys(fields)],
  additionalProperties: false,
});
const oneOfWords = (values: readonly string[]): JsonSchema => ({ type: 'string', enum: [...values] });

export function buildEnvelopeSchema(
  tools: readonly string[], kinds: readonly EnvelopeKind[], options: SchemaOptions & { maxCalls?: 1 | 2 } = {},
): JsonSchema {
  const { maxCalls = 1, ...rest } = options;
  const calls = buildLocalSchema(tools, { ...rest, certain: true });
  const fields: Partial<Record<EnvelopeKind, Record<string, JsonSchema>>> = {
    execute: { calls: { type: 'array', items: calls, minItems: 1, maxItems: maxCalls } },
    clarify: { targetEntity: oneOfWords(entitiesFor(tools)), missingField: oneOfWords(MISSING) },
    read_data: { scope: oneOfWords(SCOPES) },
    app_help: { topic: oneOfWords(HELP_TOPICS) },
  };
  return { oneOf: kinds.map((kind) => option(kind, fields[kind])) };
}

/** Anything that is not exactly one allowed envelope is nothing at all, so it can never become a card or a reply. */
export function parseEnvelope(raw: string | undefined, schema: JsonSchema): LocalEnvelope | undefined {
  try {
    const value: unknown = JSON.parse((raw ?? '').trim());
    return matchesSchema(value, schema) ? value as LocalEnvelope : undefined;
  } catch {
    return undefined;
  }
}

export const KIND_GUIDE: Record<EnvelopeKind, string> = {
  execute: 'the user asks for an action with enough detail. calls:[{tool, args}]',
  clarify: 'the user wants an action but a required detail is missing. targetEntity, missingField',
  read_data: 'the user asks what is in their own day or lists. scope',
  app_help: 'the user asks what this app or assistant can do, or which details it needs. topic',
  greeting: 'hello, thanks or how are you',
  needs_web: 'live prices, weather, news, sports or places',
  unsupported: 'anything else: advice, stories, general knowledge, feelings',
};

/** Never copied from the holdout. Shown only for the kinds a message may use. */
const KIND_EXAMPLES: ReadonlyArray<{ text: string; envelope: LocalEnvelope }> = [
  { text: 'بص كده على حالة المية', envelope: { kind: 'read_data', scope: 'water' } },
  { text: 'التطبيق ده ينفعني في إيه', envelope: { kind: 'app_help', topic: 'overview' } },
  { text: 'يا هلا منور', envelope: { kind: 'greeting' } },
  { text: 'الدهب وصل كام', envelope: { kind: 'needs_web' } },
  { text: 'قولي نكتة', envelope: { kind: 'unsupported' } },
];

const CLARIFY_EXAMPLES: ReadonlyArray<{ text: string; envelope: LocalEnvelope & Clarify }> = [
  { text: 'احجزلي ميعاد عند الحلاق', envelope: { kind: 'clarify', targetEntity: 'event', missingField: 'time' } },
  { text: 'ضيف عادة تمارين إطالة', envelope: { kind: 'clarify', targetEntity: 'habit', missingField: 'anchor' } },
  { text: 'ضيف دوا ضغط', envelope: { kind: 'clarify', targetEntity: 'med', missingField: 'dose_times' } },
  { text: 'عايز مهمة جديدة', envelope: { kind: 'clarify', targetEntity: 'task', missingField: 'name' } },
];

export interface EnvelopeShot { text: string; reply: object }
export function envelopeShots(kinds: readonly EnvelopeKind[], tools: readonly string[], examples: readonly LocalExample[]): EnvelopeShot[] {
  const entities = entitiesFor(tools);
  const clarify = kinds.includes('clarify') ? CLARIFY_EXAMPLES.filter(({ envelope }) => entities.includes(envelope.targetEntity)).slice(0, 1) : [];
  return [
    ...[...clarify, ...KIND_EXAMPLES].filter(({ envelope }) => kinds.includes(envelope.kind)).map(({ text, envelope }) => ({ text, reply: envelope })),
    ...examples.map(({ text, tool, args }) => ({ text, reply: { kind: 'execute', calls: [{ tool, args }] } })),
  ];
}
