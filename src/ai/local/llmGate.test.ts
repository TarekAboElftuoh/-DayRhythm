/** P4.9 LLM gate. Runs only in `ai-models.yml`, against a llama-server holding the pinned Pack 2 file. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { llmTools } from './localBrain';
import { examplesFor } from './localExamples';
import { generateLocalRound } from './localProvider';
import { matchesSchema } from './toolJsonSchema';
import type { Complete } from './llmClient';
import { holdout, isAction, rankerFrom, stateFor, toolOf } from '../router/gateFixtures';

const url = process.env.AI_GATE_LLM_URL;
const path = process.env.AI_GATE_VECTORS;
const context = {
  nowMs: Date.parse('2026-12-22T12:10:00Z'), timeZone: 'Africa/Cairo',
  events: [{ id: 'ev1', summary: 'اجتماع الشغل', start: '2026-12-23T11:00:00' }],
  tasks: [{ id: 't1', title: 'دفع فاتورة النت' }],
  medications: [{ id: 'm1', name: 'كونكور', time24: '09:00' }, { id: 'm2', name: 'فيتامين د', time24: '21:00' }],
  habits: [{ id: 'h1', title: 'قراءة' }, { id: 'h2', title: 'مشي' }], creative: [{ id: 'c1', name: 'رسم' }],
};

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
