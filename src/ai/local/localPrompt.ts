/** The tool-routing prompt: argument guide first (stable, so llama-server can reuse it), live state last. */
import type { AiLlmMessage } from '../native/aiBridgeTypes';
import type { LiveItem, LocalState } from './liveState';
import { indexItems } from './liveState';
import { buildSnapshot, type SnapshotSection } from './localSnapshot';
import { TOOL_GUIDE } from './localTools';
import { envelopeShots, KIND_GUIDE, type EnvelopeKind } from './localEnvelope';

export interface LocalPromptContext extends LocalState {
  nowMs: number;
  /** Settings keys this message may touch, chosen by `chooseTools`. */
  settings?: readonly string[];
  items?: readonly LiveItem[];
  /** See `SchemaOptions.certain`. */
  certain?: boolean;
}

export interface LocalExample { text: string; tool: string; args: Record<string, unknown> }

/**
 * The window (`ctx` in core/ai-packs.json) is 4096 tokens including the reply. Measured on the real Qwen3.5 this
 * text costs one token per 2.1 to 2.6 characters, so 6800 characters plus 384 reply tokens stay inside it.
 */
export const MAX_PROMPT_CHARS = 6_800;
const MAX_SNAPSHOT_CHARS = 2_600;
const MAX_USER_CHARS = 500;

const SECTION: Record<string, SnapshotSection> = {
  propose_calendar_actions: 'events', propose_task_actions: 'tasks', propose_habit_actions: 'habits',
  propose_medication_actions: 'meds', propose_creative_actions: 'activities', propose_memory_actions: 'memory',
  propose_hydration_actions: 'water', propose_focus_actions: 'now', propose_alarm_actions: 'now', propose_shield_actions: 'now',
};

export interface PromptOptions {
  /** The envelope kinds on offer. Without them the prompt asks for one bare call, as `scripts/ai-gate` does. */
  kinds?: readonly EnvelopeKind[];
  /** The retry: fewer examples and a short live state. */
  compact?: boolean;
}

const COMPACT_SNAPSHOT_CHARS = 600;

export function buildLocalMessages(
  text: string, tools: readonly string[], context: LocalPromptContext, examples: readonly LocalExample[],
  { kinds, compact = false }: PromptOptions = {},
): AiLlmMessage[] {
  const guide = [
    ...(kinds ? [
      'You sort one Egyptian Arabic message for the DayRhythm app into one JSON object. You never write a reply.',
      'Kinds:',
      ...kinds.map((kind) => `- ${kind}: ${KIND_GUIDE[kind]}`),
    ] : ['You turn one Egyptian Arabic request into one JSON tool call for the DayRhythm app.']),
    ...(tools.length ? ['Tools and their arguments:'] : []),
    ...tools.map((tool) => `- ${tool}: ${TOOL_GUIDE[tool] ?? ''}`),
    'Rules:',
    kinds ? '- A question about what you can do is app_help, never execute.'
      : '- Use {"tool":"none"} for chat, advice, negations and anything outside these tools.',
    '- Include every detail the user said: day, time, list, duration, repeat. Dates are YYYY-MM-DD, times are 24h HH:MM.',
    '- Never add a time, amount or note the user did not say. Titles use the user\'s own words, without the day or time.',
    '- To edit, finish or delete something, copy its code (like t2 or e1) from the live state into the id field.',
  ].join('\n');
  const picked = examples.slice(0, compact ? 1 : 4);
  const replies = kinds ? envelopeShots(kinds, tools, picked) : picked.map(({ text: said, tool, args }) => ({ text: said, reply: { tool, args } }));
  const shots = replies.flatMap(({ text: said, reply }): AiLlmMessage[] => [
    { role: 'user', content: said },
    { role: 'assistant', content: JSON.stringify(reply) },
  ]);
  const user = text.slice(0, MAX_USER_CHARS);
  const used = guide.length + shots.reduce((sum, { content }) => sum + content.length, 0) + user.length;
  const snapshot = buildSnapshot({
    text, state: context, nowMs: context.nowMs, items: context.items ?? indexItems(context, context.nowMs), aliases: true,
    sections: [...new Set(tools.flatMap((tool) => SECTION[tool] ?? []))],
    settings: tools.includes('update_app_settings') ? context.settings : undefined,
    maxChars: Math.max(300, Math.min(compact ? COMPACT_SNAPSHOT_CHARS : MAX_SNAPSHOT_CHARS, MAX_PROMPT_CHARS - used)),
  });
  return [
    { role: 'system', content: guide },
    ...shots,
    { role: 'user', content: `Live state:\n${snapshot}\n\nRequest: ${user}` },
  ];
}
