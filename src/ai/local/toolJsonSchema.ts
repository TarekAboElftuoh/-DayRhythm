/**
 * JSON Schema for the supported local tools. llama.cpp turns it into a GBNF grammar that constrains the
 * reply; `parseLocalReply` checks the same schema again because a grammar is not a guarantee.
 */
import { getAction } from '../registry';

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

/** Write tools the small model may use. Settings and profile schemas are never shown to it. */
export const LOCAL_LLM_TOOLS = new Set([
  'propose_calendar_actions', 'propose_task_actions', 'propose_medication_actions', 'propose_creative_actions',
  'propose_habit_actions', 'propose_hydration_actions', 'propose_focus_actions', 'propose_alarm_actions',
  'propose_shield_actions', 'propose_ritual_actions', 'propose_memory_actions', 'get_day', 'get_history',
]);

export function toJsonSchema(node: Record<string, unknown>): JsonSchema {
  const out: JsonSchema = { type: String(node.type ?? 'string').toLowerCase() };
  if (Array.isArray(node.enum)) out.enum = node.enum;
  if (out.type === 'array') {
    out.items = toJsonSchema((node.items ?? {}) as Record<string, unknown>);
    out.minItems = 1;
    out.maxItems = 3;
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

export function buildLocalSchema(tools: readonly string[]): JsonSchema {
  const calls = tools.flatMap((tool) => {
    const action = LOCAL_LLM_TOOLS.has(tool) ? getAction(tool) : undefined;
    return action ? [call(tool, toJsonSchema(action.schema))] : [];
  });
  return { oneOf: [...calls, call('none')] };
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
