/** P4.9 LLM gate + P4.9a none-diagnosis harness. Live calls run only in `ai-models.yml` against llama-server. */
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { getAction } from '../registry';
import { holdout, isAction, rankerFrom, stateFor, toolOf } from '../router/gateFixtures';
import type { AiLlmMessage } from '../native/aiBridgeTypes';
import devRows from './llmDevSet.json';
import type { Complete } from './llmClient';
import { llmTools } from './localBrain';
import { examplesFor } from './localExamples';
import { buildLocalMessages, type LocalPromptContext } from './localPrompt';
import { generateLocalRound, parseLocalReply } from './localProvider';
import { buildLocalSchema, LOCAL_LLM_TOOLS, matchesSchema, toJsonSchema, type JsonSchema } from './toolJsonSchema';

interface DevRow { id: string; text: string; expected: string; tools: string[]; activeAlert?: boolean }
type VariantName = 'current' | 'described' | 'no_none';
interface VariantSpec { messages: AiLlmMessage[]; schema: JsonSchema }

const DEV_SET = devRows as readonly DevRow[];
const url = process.env.AI_GATE_LLM_URL;
const path = process.env.AI_GATE_VECTORS;
const diag = process.env.AI_GATE_LLM_DIAG === '1';
const logPath = process.env.AI_GATE_LLM_LOG;
const context: LocalPromptContext = {
  nowMs: Date.parse('2026-12-22T12:10:00Z'), timeZone: 'Africa/Cairo',
  events: [{ id: 'ev1', summary: 'اجتماع الشغل', start: '2026-12-23T11:00:00' }],
  tasks: [{ id: 't1', title: 'دفع فاتورة النت' }],
  medications: [{ id: 'm1', name: 'كونكور', time24: '09:00' }, { id: 'm2', name: 'فيتامين د', time24: '21:00' }],
  habits: [{ id: 'h1', title: 'قراءة' }, { id: 'h2', title: 'مشي' }], creative: [{ id: 'c1', name: 'رسم' }],
};

function describeTool(tool: string): string {
  const action = getAction(tool);
  if (!action) return tool;
  const meaning = action.description.split(/[.!\n]/)[0]?.trim().slice(0, 90) ?? tool;
  const schema = toJsonSchema(action.schema);
  const props = schema.properties ?? {};
  const listKey = Object.keys(props).find((k) => props[k]?.type === 'array');
  if (listKey && props[listKey]?.items?.properties) {
    const item = props[listKey].items;
    const ops = Array.isArray(item.properties?.operation?.enum) ? item.properties.operation.enum.join('|') : '';
    const req = (item.required ?? []).join(',');
    const keys = Object.keys(item.properties ?? {}).filter((k) => k !== 'operation').slice(0, 6).join(',');
    return `- ${tool}: ${meaning}. args: {summaryAr, ${listKey}: [{operation(${ops}), ${keys}}]}` + (req ? ` (req: ${req})` : '');
  }
  const args = Object.entries(props).map(([k, v]) => (Array.isArray(v.enum) ? `${k}(${v.enum.join('|')})` : k)).join(', ');
  return `- ${tool}: ${meaning}. args: {${args}}`;
}

function buildVariant(variant: VariantName, row: DevRow): VariantSpec {
  const ctx: LocalPromptContext = { ...context, activeAlertKey: row.activeAlert ? 'alarm_2026-12-22_14:10' : undefined };
  const baseSchema = buildLocalSchema(row.tools);
  const baseMessages = buildLocalMessages(row.text, row.tools, ctx, examplesFor(row.tools));
  if (variant === 'current') return { messages: baseMessages, schema: baseSchema };
  const allowNone = variant !== 'no_none';
  const lines = [
    'You turn one Egyptian Arabic request into one JSON tool call.',
    ...row.tools.map(describeTool),
    allowNone
      ? 'Call the matching tool whenever the user asks for one of the actions above. Use {"tool":"none"} ONLY for unrelated questions, negations, or out-of-scope requests.'
      : 'Pick the best matching tool from the list above and fill its JSON arguments.',
    ...baseMessages[0].content.split('\n').slice(3),
  ];
  const messages: AiLlmMessage[] = [{ role: 'system', content: lines.join('\n') }, ...baseMessages.slice(1)];
  const schema: JsonSchema = allowNone
    ? baseSchema
    : { oneOf: (baseSchema.oneOf ?? []).filter((o) => o.properties?.tool?.const !== 'none') };
  return { messages, schema };
}

async function callLlama(spec: VariantSpec): Promise<string | undefined> {
  const response = await fetch(`${url}/v1/chat/completions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages: spec.messages, max_tokens: 256, temperature: 0,
      response_format: { type: 'json_schema', json_schema: { name: 'call', schema: spec.schema } },
    }),
  });
  return ((await response.json()) as { choices?: Array<{ message: { content: string } }> }).choices?.[0]?.message.content;
}

describe('P4.9a dev set and diagnostic variants', () => {
  it('covers all LOCAL_LLM_TOOLS plus none rows with valid distractors', () => {
    expect(DEV_SET.length).toBeGreaterThanOrEqual(55);
    expect(new Set(DEV_SET.map((r) => r.id)).size).toBe(DEV_SET.length);
    const positive = DEV_SET.filter((r) => r.expected !== 'none');
    expect(new Set(positive.map((r) => r.expected))).toEqual(LOCAL_LLM_TOOLS);
    expect(DEV_SET.length - positive.length).toBeGreaterThanOrEqual(6);
    for (const row of DEV_SET) {
      expect(row.tools).toHaveLength(2);
      expect(new Set(row.tools).size).toBe(2);
      for (const tool of row.tools) expect(LOCAL_LLM_TOOLS.has(tool)).toBe(true);
      if (row.expected !== 'none') expect(row.tools).toContain(row.expected);
    }
  });

  it('builds valid current, described, and no_none variant prompts and schemas', () => {
    const sample = DEV_SET[0];
    const cur = buildVariant('current', sample);
    const desc = buildVariant('described', sample);
    const noNone = buildVariant('no_none', sample);
    expect(desc.messages[0].content).toContain('operation(');
    expect(desc.messages[0].content).toContain(sample.expected);
    expect(cur.schema.oneOf).toHaveLength(3);
    expect(desc.schema.oneOf).toHaveLength(3);
    expect(noNone.schema.oneOf).toHaveLength(2);
    expect(matchesSchema({ tool: 'none' }, cur.schema)).toBe(true);
    expect(matchesSchema({ tool: 'none' }, noNone.schema)).toBe(false);
  });
});

describe.skipIf(!url || !diag)('P4.9a LLM diagnosis', () => {
  it('compares current, described, and no_none variants and logs raw replies', async () => {
    if (logPath) writeFileSync(logPath, '', 'utf8');
    const variants: VariantName[] = ['current', 'described', 'no_none'];
    const posTotal = DEV_SET.filter((r) => r.expected !== 'none').length;
    const negTotal = DEV_SET.length - posTotal;
    let bestPct = 0;
    for (const variant of variants) {
      let valid = 0, right = 0, noneOnPos = 0, wrongOnPos = 0, fpOnNone = 0;
      for (const row of DEV_SET) {
        const spec = buildVariant(variant, row);
        const raw = await callLlama(spec);
        let isValid = false;
        try { isValid = matchesSchema(JSON.parse(raw ?? ''), spec.schema); } catch { /* invalid json */ }
        if (isValid) valid++;
        const picked = parseLocalReply(raw, spec.schema).parts[0]?.functionCall?.name ?? 'none';
        if (row.expected === 'none') {
          if (picked !== 'none') fpOnNone++;
        } else if (picked === row.expected) right++;
        else if (picked === 'none') noneOnPos++;
        else wrongOnPos++;
        const record = { variant, id: row.id, expected: row.expected, tools: row.tools, picked, valid: isValid, raw: raw ?? '' };
        console.info(`[P4.9a] ${JSON.stringify(record)}`);
        if (logPath) appendFileSync(logPath, `${JSON.stringify(record)}\n`, 'utf8');
      }
      const pct = Number(((right / posTotal) * 100).toFixed(1));
      if (pct > bestPct) bestPct = pct;
      console.info(
        `[P4.9a SUMMARY] variant=${variant} valid=${valid}/${DEV_SET.length} right=${right}/${posTotal} (${pct}%) `
        + `none_on_pos=${noneOnPos} wrong_on_pos=${wrongOnPos} fp_on_none=${fpOnNone}/${negTotal}`,
      );
    }
    console.info(`[P4.9a STOP-RULE] best=${bestPct}% (bar=85%)`);
    expect(posTotal).toBeGreaterThan(0);
  }, 1_800_000);
});

describe.skipIf(!url || !path)('Tier-2 LLM gate', () => {
  it('gives valid JSON, the right tool and almost no wrong action', async () => {
    const rank = rankerFrom(JSON.parse(readFileSync(path as string, 'utf8')) as Record<string, number[]>);
    let calls = 0, valid = 0, right = 0;
    const wrong: string[] = [];
    for (const row of holdout) {
      const tools = llmTools(row.text, rank(row.text));
      if (!tools.length) continue;
      const complete: Complete = async (prompt) => {
        const response = await fetch(`${url}/v1/chat/completions`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ messages: prompt.messages, max_tokens: prompt.maxTokens, temperature: 0,
            response_format: { type: 'json_schema', json_schema: { name: 'call', schema: prompt.jsonSchema } } }),
        });
        const text = ((await response.json()) as { choices?: Array<{ message: { content: string } }> }).choices?.[0]?.message.content;
        calls++;
        try { if (matchesSchema(JSON.parse(text ?? ''), prompt.jsonSchema)) valid++; } catch { /* counted as invalid */ }
        return text;
      };
      const round = await generateLocalRound({ text: row.text, tools, examples: examplesFor(tools),
        context: { ...context, activeAlertKey: stateFor(row.id).runtime?.activeAlert?.occurrenceKey } },
      new AbortController().signal, complete);
      const tool = round.parts[0]?.functionCall?.name;
      if (!tool) continue;
      if (tool === toolOf(row.tool)) right++;
      else wrong.push(row.id);
    }
    const actions = holdout.filter((row) => isAction(row.tool)).length;
    console.info(`valid JSON ${valid}/${calls}; right tool ${right}/${actions}; wrong ${wrong.join(' ') || 'none'}`);
    expect(valid).toBe(calls);
    expect(right / actions).toBeGreaterThanOrEqual(0.85);
    expect(wrong.length / holdout.length).toBeLessThanOrEqual(0.02);
  }, 1_200_000);
});
