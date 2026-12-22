import { describe, expect, it, vi } from 'vitest';
import { generateLocalRound, parseLocalReply } from './localProvider';
import { buildLocalSchema } from './toolJsonSchema';
import type { Complete } from './llmClient';

const context = {
  nowMs: Date.parse('2026-12-22T12:10:00Z'), timeZone: 'Africa/Cairo',
  events: [{ id: 'ev1', summary: 'اجتماع', start: '2026-12-23T11:00:00' }],
  tasks: [], medications: [{ id: 'm1', name: 'كونكور' }], habits: [], creative: [],
};
const schema = buildLocalSchema(['propose_hydration_actions']);
const good = JSON.stringify({ tool: 'propose_hydration_actions', args: { summaryAr: 'كوباية', hydrationActions: [{ operation: 'add_cups', cups: 1 }] } });

describe('local model replies', () => {
  it('keeps a reply that matches the routed schema', () => {
    expect(parseLocalReply(good, schema).parts[0].functionCall?.name).toBe('propose_hydration_actions');
  });

  it.each([
    undefined, 'not json', '{"tool":"none"}', `${good} extra`,
    '{"tool":"update_app_settings","args":{}}',
    '{"tool":"propose_hydration_actions","args":{"summaryAr":"x","hydrationActions":[{"operation":"drink"}]}}',
    '{"tool":"propose_hydration_actions","args":{"summaryAr":"x","hydrationActions":[]}}',
    '{"tool":"propose_hydration_actions","args":{"summaryAr":"x","hydrationActions":[{"operation":"add_cups","extra":1}]}}',
  ])('never turns %s into a call', (raw) => expect(parseLocalReply(raw, schema).parts).toEqual([]));

  it('never offers the settings schema', () => {
    expect(buildLocalSchema(['update_app_settings', 'propose_profile_updates']).oneOf).toHaveLength(1);
  });

  it('sends only the ids the routed tools need', async () => {
    const complete = vi.fn<Complete>(async () => good);
    await generateLocalRound({ text: 'شربت', tools: ['propose_hydration_actions'], context, examples: [] }, new AbortController().signal, complete);
    const [prompt] = complete.mock.calls[0];
    expect(prompt.packId).toBe('llm-lfm');
    expect(prompt.messages[0].content).not.toContain('ev1');
    expect(prompt.messages[0].content).not.toContain('كونكور');
  });
});
