/** A short prompt: the routed tools, two or three examples and only the ids those tools need. */
import type { AiLlmMessage } from '../native/aiBridgeTypes';

export interface LocalPromptContext {
  nowMs: number;
  timeZone: string;
  events: ReadonlyArray<{ id: string; summary: string; start: string }>;
  tasks: ReadonlyArray<{ id: string; title: string }>;
  medications: ReadonlyArray<{ id: string; name: string; time24?: string }>;
  habits: ReadonlyArray<{ id: string; title: string }>;
  creative: ReadonlyArray<{ id: string; name: string }>;
  activeAlertKey?: string;
}

export interface LocalExample { text: string; tool: string; args: Record<string, unknown> }

const clip = (text: string, length = 40) => text.replace(/\s+/g, ' ').slice(0, length);

function idLines(tools: readonly string[], c: LocalPromptContext): string[] {
  const lines: string[] = [];
  const add = (tool: string, label: string, rows: string[]) => {
    if (tools.includes(tool) && rows.length) lines.push(`${label}: ${rows.slice(0, 8).join(' | ')}`);
  };
  add('propose_calendar_actions', 'events', c.events.map((e) => `${e.id}=${clip(e.summary)} @${e.start.slice(0, 16)}`));
  add('propose_task_actions', 'tasks', c.tasks.map((t) => `${t.id}=${clip(t.title)}`));
  add('propose_medication_actions', 'medications', c.medications.map((m) => `${m.id}=${clip(m.name)} ${m.time24 ?? ''}`));
  add('propose_habit_actions', 'habits', c.habits.map((h) => `${h.id}=${clip(h.title)}`));
  add('propose_creative_actions', 'activities', c.creative.map((a) => `${a.id}=${clip(a.name)}`));
  if (tools.includes('propose_alarm_actions') && c.activeAlertKey) lines.push(`active alert key: ${c.activeAlertKey}`);
  return lines;
}

export function buildLocalMessages(
  text: string, tools: readonly string[], context: LocalPromptContext, examples: readonly LocalExample[],
): AiLlmMessage[] {
  const now = new Intl.DateTimeFormat('en-CA', {
    timeZone: context.timeZone, weekday: 'long', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(context.nowMs);
  const system = [
    'You turn one Egyptian Arabic request into one JSON tool call.',
    `Tools: ${tools.join(', ')}, none.`,
    'Use {"tool":"none"} for questions about health, news or facts, for a negated or unclear request, and when unsure.',
    'Never invent an id, a time or an amount the user did not say. Write titles in the user\'s own words.',
    `Now: ${now} (${context.timeZone}).`,
    ...idLines(tools, context),
  ].join('\n');
  return [
    { role: 'system', content: system },
    ...examples.slice(0, 3).flatMap((example): AiLlmMessage[] => [
      { role: 'user', content: example.text },
      { role: 'assistant', content: JSON.stringify({ tool: example.tool, args: example.args }) },
    ]),
    { role: 'user', content: text.slice(0, 400) },
  ];
}
