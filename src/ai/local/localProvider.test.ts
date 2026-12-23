import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateLocalRound, parseLocalReply } from './localProvider';
import { getLocalBrain, LOCAL_GATES } from './localBrain';
import { refreshLocalPacks } from './localPacks';
import { buildLocalSchema } from './toolJsonSchema';
import { AI_EVENTS } from '../native/aiBridgeTypes';
import type { Complete } from './llmClient';

const context = {
  nowMs: Date.parse('2026-12-22T12:10:00Z'), timeZone: 'Africa/Cairo',
  events: [{ id: 'ev1', summary: 'اجتماع', start: '2026-12-23T11:00:00' }],
  tasks: [], medications: [{ id: 'm1', name: 'كونكور' }], habits: [], creative: [],
};
const schema = buildLocalSchema(['propose_hydration_actions']);
const call = { tool: 'propose_hydration_actions', args: { hydrationActions: [{ operation: 'add_cups', cups: 1 }] } };
const envelope = JSON.stringify({ kind: 'execute', calls: [call] });
const good = JSON.stringify({ tool: 'propose_hydration_actions', args: { hydrationActions: [{ operation: 'add_cups', cups: 1 }] } });

describe('local model replies', () => {
  it('keeps a reply that matches the routed schema', () => {
    expect(parseLocalReply(good, schema).parts[0].functionCall?.name).toBe('propose_hydration_actions');
  });

  it.each([
    undefined, 'not json', '{"tool":"none"}', `${good} extra`,
    '{"tool":"update_app_settings","args":{}}',
    '{"tool":"propose_hydration_actions","args":{"hydrationActions":[{"operation":"drink"}]}}',
    '{"tool":"propose_hydration_actions","args":{"hydrationActions":[]}}',
    '{"tool":"propose_hydration_actions","args":{"hydrationActions":[{"operation":"add_cups","extra":1}]}}',
  ])('never turns %s into a call', (raw) => expect(parseLocalReply(raw, schema).parts).toEqual([]));

  it('offers settings without the raw profile tool', () => {
    expect(buildLocalSchema(['update_app_settings', 'propose_profile_updates']).oneOf).toHaveLength(2);
  });

  it('sends only the ids the routed tools need', async () => {
    const complete = vi.fn<Complete>(async () => envelope);
    await generateLocalRound({ text: 'شربت', tools: ['propose_hydration_actions'], context, examples: [] }, new AbortController().signal, complete);
    const [prompt] = complete.mock.calls[0];
    expect(prompt.packId).toBe('llm-qwen35-4b');
    expect(prompt.messages[0].content).not.toContain('ev1');
    expect(prompt.messages[0].content).not.toContain('كونكور');
  });
});

describe('Qwen readiness and direct tool selection', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('requires the Qwen pack and LLM engine, and runs with embeddings disabled', async () => {
    const win = new EventTarget();
    const emit = (name: string, detail: unknown) => win.dispatchEvent(new CustomEvent(name, { detail }));
    let packId = 'other-pack';
    let llm = true;
    const postMessage = vi.fn((message: string) => {
      const request = JSON.parse(message);
      if (request.op === 'caps') emit(AI_EVENTS.caps, {
        v: 1, platform: 'android', engines: { llm, embed: false, stt: false, voiceprint: false },
        packs: [{ packId, state: 'ready' }],
      });
      if (request.op === 'llm.prompt') emit(AI_EVENTS.llmChunk, {
        reqId: request.reqId, deltaText: envelope, done: true, finishReason: 'stop',
      });
    });
    vi.stubGlobal('window', Object.assign(win, { DayRhythmAi: { postMessage } }));
    const turn = { ...context, text: 'ممكن تسجل كوباية ميه' };
    expect(LOCAL_GATES.tier2).toBe(true);
    await refreshLocalPacks();
    expect(getLocalBrain(turn)).toBeUndefined();
    packId = 'llm-qwen35-4b';
    llm = false;
    await refreshLocalPacks();
    expect(getLocalBrain(turn)).toBeUndefined();
    llm = true;
    await refreshLocalPacks();
    const answer = getLocalBrain(turn)?.answer;
    expect(answer).toBeDefined();
    await expect(answer?.(new AbortController().signal)).resolves.toMatchObject({
      pendingProposal: { status: 'pending', summaryAr: expect.stringContaining('كوباية مية'), hydrationActions: [{ operation: 'add_cups', cups: 1 }] },
    });
    expect(getLocalBrain({ ...turn, text: 'ازاي اعالج الصداع' })?.answer).toBeUndefined();
    const request = postMessage.mock.calls.map(([message]) => JSON.parse(message)).find((item) => item.op === 'llm.prompt');
    expect(request).toMatchObject({ packId });
    expect(JSON.stringify(request.jsonSchema)).toContain('propose_hydration_actions');
    expect(JSON.stringify(request.jsonSchema).length).toBeLessThanOrEqual(16_384);
  });
});
