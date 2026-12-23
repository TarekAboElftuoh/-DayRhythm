/**
 * JSON Schema for the supported local tools. llama.cpp turns it into a GBNF grammar that constrains the
 * reply; `parseLocalReply` checks the same schema again because a grammar is not a guarantee.
 */
import { normalizeEgyptian } from '../egyptian/normalize';
import { getAction } from '../registry';
import { TOOL_GUIDE } from './localTools';
import { localSettingsProperties } from './settingsKeys';

export interface JsonSchema {
  type?: string;
  const?: string;
  enum?: unknown[];
  properties?: Record<string, JsonSchema>;
  required?: string[];
  items?: JsonSchema;
  oneOf?: JsonSchema[];
  additionalProperties?: boolean;
  minItems?: number;
  maxItems?: number;
  maxLength?: number;
}

/** Every internal tool. `propose_profile_updates` is folded into `update_app_settings`: same card, same validator. */
export const LOCAL_LLM_TOOLS = new Set(Object.keys(TOOL_GUIDE));

/** Gemini's schemas only describe these in prose; the grammar needs the exact values. */
const VALUES: Record<string, Record<string, string[]>> = {
  propose_calendar_actions: {
    operation: ['create', 'update', 'delete'], recurrenceRule: ['DAILY', 'WEEKLY'],
  },
  propose_task_actions: { operation: ['create', 'update', 'complete', 'reopen', 'delete'] },
  propose_medication_actions: { operation: ['add', 'update', 'remove', 'mark_taken'] },
  propose_creative_actions: { operation: ['add', 'update', 'remove', 'log_session'], cadence: ['daily', 'weekly', 'monthly'] },
  propose_memory_actions: {
    operation: ['add', 'update', 'remove'],
    category: ['priority', 'sleep', 'fasting', 'hydration', 'work_devops', 'travel', 'general'],
  },
};
/** Filled in by code from live state, so the model never has to copy them. */
const HIDDEN = new Set(['summaryAr', 'calendarId', 'occurrenceKey']);
/** Offered only when the message mentions them: the model fills any optional field it can see, slowly and wrongly. */
const ON_REQUEST: ReadonlyArray<[RegExp, string[]]> = [
  [/(?:^| )(?:كل|يوميا|اسبوعيا|شهريا|يتكرر|تتكرر|متكرر|متكرره)(?= |$)/u, ['recurrence', 'recurrenceRule', 'byDays', 'applyToAllDays']],
  [/(?:^| )(?:كل|ايام|يوم|يوميا)(?= |$)/u, ['daysOfWeek']],
  [/(?:^| )(?:قبل|بعد|مع|عند|وقت) (?:صلاه |اذان |ال)/u, ['prayerAnchor', 'doseAnchors']],
  [/(?:^| )(?:فرعيه|خطوات|فيها)(?= |$)/u, ['subtasks']],
  [/(?:^| )(?:شيل|امسح|الغي|لغي|من غير|بدون)(?= |$)/u, ['clear']],
  [/(?:^| )(?:ملاحظه|ملاحظات|ملحوظه|تفاصيل|وصف|اكتب)(?= |$)/u, ['notes', 'description', 'doseNote']],
  [/اولويه|ضروري|عاجل|مستعجل|urgent/u, ['priority']],
  [/صيام|صايم|فطار|سحور/u, ['fastingPolicy', 'skipOnFasting']],
  [/تداخل/u, ['allowOverlap']],
  [/باقي|فاضل|علبه|شريط|جرعه|جرعات|حبايه|كورس/u, ['remainingDoses', 'totalDoses', 'packSize', 'stripSize', 'refillAlertDays', 'courseEndDate']],
  [/كتله|بلوك/u, ['blockId']],
];
const SEVERAL = /[،,\n;؛]|(?:^| )(?:و(?!قت|ضع|زن|احد|رايا)\S+|\S+تين|مهام)(?= |$)/u;

export interface SchemaOptions {
  settings?: readonly string[];
  /** The message: trims optional fields nobody asked for. Without it the full schema is built. */
  text?: string;
  /** A clear command on a known topic, so "no tool" is not an answer. */
  certain?: boolean;
}

export function toJsonSchema(node: Record<string, unknown>): JsonSchema {
  const out: JsonSchema = { type: String(node.type ?? 'string').toLowerCase() };
  if (Array.isArray(node.enum)) out.enum = node.enum;
  if (out.type === 'array') {
    out.items = toJsonSchema((node.items ?? {}) as Record<string, unknown>);
    out.minItems = 1;
    // Weekday lists need seven entries; a list of actions or subtasks stays short.
    out.maxItems = out.items.type === 'object' ? 5 : 11;
  }
  if (out.type === 'object') {
    const properties = (node.properties ?? {}) as Record<string, Record<string, unknown>>;
    out.properties = Object.fromEntries(Object.entries(properties).map(([key, value]) => [key, toJsonSchema(value)]));
    out.required = Array.isArray(node.required) ? (node.required as string[]) : [];
    out.additionalProperties = false;
  }
  return out;
}

const call = (tool: string, args?: JsonSchema): JsonSchema => ({
  type: 'object',
  properties: { tool: { type: 'string', const: tool }, ...(args ? { args } : {}) },
  required: args ? ['tool', 'args'] : ['tool'],
  additionalProperties: false,
});

type Node = { properties?: Record<string, Node>; items?: Node; required?: string[] } & Record<string, unknown>;

function toolSchema(tool: string, { settings, text }: SchemaOptions): JsonSchema | undefined {
  const clean = text === undefined ? undefined : normalizeEgyptian(text);
  const unasked = new Set(clean === undefined ? [] : ON_REQUEST.flatMap(([asked, keys]) => asked.test(clean) ? [] : keys));
  const schema = getAction(tool)?.schema as Node | undefined;
  if (!schema) return undefined;
  if (tool === 'update_app_settings') {
    const patch = { type: 'OBJECT', properties: localSettingsProperties(settings) };
    return toJsonSchema({ type: 'OBJECT', required: ['patch'], properties: { patch } });
  }
  const visible = (node: Node): Node => ({
    ...node,
    required: node.required?.filter((key) => !HIDDEN.has(key)),
    properties: Object.fromEntries(Object.entries(node.properties ?? {}).flatMap(([key, value]) => {
      if (HIDDEN.has(key) || unasked.has(key)) return [];
      const known = VALUES[tool]?.[key];
      return [[key, value.items?.properties ? { ...value, items: visible(value.items) } : known ? { ...value, enum: known } : value]];
    })),
  });
  const out = toJsonSchema(visible(schema));
  // One request, one item: an open-ended list tempts the model into repeating itself until it is cut off.
  if (clean !== undefined && !SEVERAL.test(clean)) {
    for (const list of Object.values(out.properties ?? {})) if (list.items?.type === 'object') list.maxItems = 1;
  }
  return out;
}

export function buildLocalSchema(tools: readonly string[], options: SchemaOptions = {}): JsonSchema {
  const calls = tools.flatMap((tool) => {
    const args = LOCAL_LLM_TOOLS.has(tool) ? toolSchema(tool, options) : undefined;
    return args ? [call(tool, args)] : [];
  });
  return { oneOf: options.certain && calls.length ? calls : [...calls, call('none')] };
}

export function matchesSchema(value: unknown, schema: JsonSchema): boolean {
  if (schema.oneOf) return schema.oneOf.some((option) => matchesSchema(value, option));
  if (schema.const !== undefined) return value === schema.const;
  if (schema.enum && !schema.enum.includes(value)) return false;
  if (schema.type === 'string') return typeof value === 'string';
  if (schema.type === 'boolean') return typeof value === 'boolean';
  if (schema.type === 'integer') return Number.isInteger(value);
  if (schema.type === 'number') return typeof value === 'number' && Number.isFinite(value);
  if (schema.type === 'array') {
    return Array.isArray(value) && value.length >= (schema.minItems ?? 0) && value.length <= (schema.maxItems ?? Infinity)
      && value.every((item) => matchesSchema(item, schema.items ?? {}));
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  const properties = schema.properties ?? {};
  return (schema.required ?? []).every((key) => key in record)
    && Object.entries(record).every(([key, item]) => Object.hasOwn(properties, key) && matchesSchema(item, properties[key]));
}
