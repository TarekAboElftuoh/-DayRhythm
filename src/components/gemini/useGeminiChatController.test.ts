import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { PersistedChatMessage } from '../../types/dayrhythm';
import { fakeEngine, NOW, state, TOMORROW, type Prompt } from '../../ai/local/localTestState';
import { refreshLocalPacks } from '../../ai/local/localPacks';
import { useGeminiChatController, type UseGeminiChatControllerParams } from './useGeminiChatController';

vi.mock('../../firebase/core', () => ({ db: {} }));
vi.mock('./useProviderMode', () => ({ readAssistantEngine: () => 'local' }));
const cloud = vi.hoisted(() => vi.fn());
vi.mock('./sendChatTurn', () => ({ sendChatTurn: cloud }));

let prompts: Prompt[];
let messages: PersistedChatMessage[];
const logCup = vi.fn(() => true);

/** Renders the hook once and sends one message through it, as the composer does. */
async function send(text: string) {
  let controller: ReturnType<typeof useGeminiChatController> | undefined;
  const nothing = () => undefined;
  const params = {
    input: '', setInput: nothing, setLoading: nothing, setStreamingMsgId: nothing, setStreamStatus: nothing, setGeminiStatus: nothing,
    abortControllerRef: { current: null }, userScrolledUpRef: { current: false }, onGoogleSignIn: async () => undefined,
    onChangeMessages: (next: React.SetStateAction<PersistedChatMessage[]>) => { messages = typeof next === 'function' ? next(messages) : next; },
    activeLocation: state.day!.location, userCoords: { lat: 0, lng: 0 }, setUserCoords: nothing, setGpsStatus: nothing,
    memories: state.memories, messages, lifeProfile: state.settingsSnapshot!.lifeProfile, language: 'ar', contextSummary: '',
    calendarEvents: state.events, dayTasks: state.tasks, medications: state.medications, habits: state.habits, resolvedHabits: undefined,
    creativePlacements: [], currentSettingsSnapshot: state.settingsSnapshot, dayState: state.day, onLogTierZeroWater: logCup,
  } as unknown as UseGeminiChatControllerParams;
  const Probe = () => { controller = useGeminiChatController(params); return null; };
  renderToStaticMarkup(React.createElement(Probe));
  await controller?.sendMessage(text);
  return messages.at(-1)!;
}

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  const engine = fakeEngine(() => ({ deltaText: '{"kind":"execute","calls":[{"tool":"propose_task_actions","args":{"taskActions":[{"operation":"create","title":"أكلم أحمد"}]}}]}' }));
  prompts = engine.prompts;
  messages = [];
  vi.stubGlobal('window', Object.assign(engine.window, { setTimeout, clearTimeout }));
  await refreshLocalPacks();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

it('passes the live app state to the local model and shows its change as a pending card', async () => {
  const reply = await send('ممكن تضيف مهمة أكلم أحمد بكرة');
  expect(prompts[0].messages.at(-1)?.content).toContain('دفع فاتورة النت');
  expect(prompts[0]).toMatchObject({ temperature: 0.1, top_p: 0.8, repeat_penalty: 1 });
  expect(reply).toMatchObject({ provider: 'local', pendingProposal: { status: 'pending', taskActions: [{ title: 'أكلم أحمد', scheduledDate: TOMORROW }] } });
  expect(cloud).not.toHaveBeenCalled();
});

it('answers a list question from the same state', async () => {
  const reply = await send('عندي مهام إيه في قائمة الشغل؟');
  expect(reply.text).toContain('مراجعة العقد');
  expect(reply.pendingProposal).toBeUndefined();
});

it('never logs water before approval', async () => {
  const reply = await send('شربت كوباية');
  expect(reply).toMatchObject({ provider: 'tier0', pendingProposal: { status: 'pending', hydrationActions: [{ operation: 'add_cups', cups: 1 }] } });
  expect(logCup).not.toHaveBeenCalled();
});

it('finishes a command from the answer to its question', async () => {
  await send('صحيني الساعة 7');
  const reply = await send('الصبح');
  expect(reply.pendingProposal?.taskActions?.[0]).toMatchObject({ scheduledTime: '07:00', scheduledDate: TOMORROW });
});

it('shows one card per command in a two-command message', async () => {
  await send('ممكن تضيف مهمة أكلم أحمد بكرة وكمان صحيني الساعة 7 الصبح');
  const cards = messages.filter((message) => message.pendingProposal);
  expect(cards.map((message) => message.pendingProposal?.status)).toEqual(['pending', 'pending']);
  expect(new Set(cards.map((message) => message.id)).size).toBe(2);
  expect(cards[0].createdAtIso! < cards[1].createdAtIso!).toBe(true);
  expect(cards[1].pendingProposal?.taskActions?.[0]).toMatchObject({ scheduledTime: '07:00' });
  expect(cards.every((message) => !('more' in message))).toBe(true);
});

it('asks about the unclear half, then builds both cards from the answer', async () => {
  const question = await send('ممكن تضيف مهمة أكلم أحمد الساعة 9 بالليل وكمان صحيني الساعة 7');
  expect(question.text).toMatch(/^بخصوص «صحيني الساعة 7»: .*الصبح ولا بالليل/u);
  expect(messages.some((message) => message.pendingProposal)).toBe(false);
  await send('الصبح');
  const times = messages.flatMap((message) => message.pendingProposal?.taskActions?.[0].scheduledTime ?? []);
  expect(times).toEqual(['21:00', '07:00']);
});

it('keeps both commands when each half needs its own question', async () => {
  await send('ممكن تضيف مهمة أكلم أحمد الساعة 9 وكمان صحيني الساعة 7');
  await send('بالليل');
  await send('الصبح');
  const times = messages.flatMap((message) => message.pendingProposal?.taskActions?.[0].scheduledTime ?? []);
  expect(times).toEqual(['21:00', '07:00']);
});

it.each([
  'ممكن تضيف مهمة أكلم أحمد بكرة وكمان صحيني الساعة 7 الصبح وبعدين ابدأ تركيز 25 دقيقة',
  'ممكن تضيف مهمة أكلم أحمد بكرة وكمان تصحيني الساعة 7 الصبح؟',
])('says the rest is still to be sent for «%s»', async (text) => {
  expect((await send(text)).text).toContain('ابعت الباقي');
});
