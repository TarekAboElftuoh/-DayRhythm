import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PersistedChatMessage } from '../../types/dayrhythm';
import type { AiProviderMode } from '../providerMode';
import { AI_EVENTS, type AiLlmChunk, type AiOpArgs } from '../native/aiBridgeTypes';
import { routeProviderTurn } from '../providerRouter';
import { isCasualChat } from '../router/greetings';
import { classifyLane } from '../router/laneIntent';
import { getLocalBrain } from './localBrain';
import { ASK_DOCTOR, recentPairs, REPHRASE } from './localChat';
import { NEEDS_WEB, UNSUPPORTED } from './localReplies';
import { execute } from './localTestState';
import { laneForLocal } from './localLane';
import { refreshLocalPacks } from './localPacks';

type Prompt = AiOpArgs['llm.prompt'];
const canRun = (prompt: Prompt) => JSON.stringify(prompt.jsonSchema).includes('"execute"');
const say = (deltaText: string): Partial<AiLlmChunk> => ({ deltaText, finishReason: 'stop' });
const NONE = say('{"kind":"unsupported"}');

let prompts: Prompt[];
let reply: (prompt: Prompt) => Partial<AiLlmChunk>;

/** The controller's path: guessed lane, then the real router and brain over a fake native engine. */
async function send(text: string, mode: AiProviderMode = 'local') {
  await refreshLocalPacks();
  const guessed = classifyLane(text);
  const lane = mode === 'local' ? laneForLocal(text, guessed) : guessed;
  const cloud = vi.fn(async () => ({ text: 'gemini' }));
  const local = lane === 'chat' ? getLocalBrain({
    text, timeZone: 'Africa/Cairo', events: [], tasks: [], medications: [], habits: [], creative: [],
    chat: mode === 'local' ? [] : undefined,
  }) : undefined;
  const result = await routeProviderTurn({
    mode, lane, online: true, context: {}, signal: new AbortController().signal, tierZero: () => undefined, cloud, local,
  });
  return { result, lane, cloud };
}

beforeEach(() => {
  prompts = [];
  reply = () => NONE;
  const win = new EventTarget();
  const emit = (name: string, detail: unknown) => queueMicrotask(() => win.dispatchEvent(new CustomEvent(name, { detail })));
  vi.stubGlobal('window', Object.assign(win, { DayRhythmAi: { postMessage: (raw: string) => {
    const message = JSON.parse(raw);
    if (message.op === 'caps') emit(AI_EVENTS.caps, {
      v: 1, platform: 'windows', engines: { llm: true, embed: false, stt: false, voiceprint: false },
      packs: [{ packId: 'llm-qwen35-4b', state: 'ready' }],
    });
    if (message.op !== 'llm.prompt') return;
    prompts.push(message);
    emit(AI_EVENTS.llmChunk, { reqId: message.reqId, deltaText: '', done: true, ...reply(message) });
  } } }));
});
afterEach(() => vi.unstubAllGlobals());

describe('Local mode conversation', () => {
  it.each(['هاي', 'يسطا', 'ازيك', 'صباح الخير', 'شكرا'])('greets back on "%s" warmly and without the model', async (text) => {
    reply = () => say('مش عايز أكون صديق');
    const { result } = await send(text);
    expect(result).toMatchObject({ provider: 'local', value: { text: expect.stringMatching(/!|؟/u) } });
    expect(JSON.stringify(result)).not.toContain('صديق');
    expect(prompts).toEqual([]);
  });

  it('sends one schema-bound prompt with the Qwen sampling for plain talk', async () => {
    const { result } = await send('ليه السما زرقا');
    expect(result).toMatchObject({ provider: 'local', value: { text: UNSUPPORTED } });
    expect(prompts).toHaveLength(1);
    expect(canRun(prompts[0])).toBe(false);
    expect(prompts[0]).toMatchObject({ temperature: 0.1, top_p: 0.8, top_k: 20, min_p: 0, presence_penalty: 1.5, repeat_penalty: 1 });
  });

  it.each([
    ['{"kind":"needs_web"}', NEEDS_WEB], ['{"kind":"greeting"}', 'أهلاً'], ['{"kind":"app_help","topic":"focus"}', 'مثال: ابدأ تركيز'],
  ])('words %s from a template', async (raw, text) => {
    reply = () => say(raw);
    expect((await send('احكيلي حاجة حلوة')).result).toMatchObject({ value: { text: expect.stringContaining(text) } });
  });

  it.each(['سعر الدولار النهارده', 'آخر أخبار مصر', 'الجو عامل ايه بكرة', 'الطقس النهارده', 'مين كسب ماتش امبارح', 'ابحث عن تاريخ القاهرة', 'أقرب صيدلية'])(
    'still needs internet for "%s"', async (text) => {
      expect((await send(text)).result).toEqual({ unavailable: 'internet' });
      expect(prompts).toEqual([]);
    });

  it.each(['يعني إيه صيام متقطع', 'أخبارك إيه', 'إيه الأخبار؟', 'أنا في الجو ده بزهق', 'إيه عاصمة كندا',
    'ممكن تضيف مهمة أشوف سعر الغسالة', 'فكرني أشيك على الطقس', 'الجو النهارده حلو أوي', 'بشرب قهوة هنا'])(
    'keeps "%s" on the device', async (text) => expect((await send(text)).lane).toBe('chat'));

  it('never shows prose the model wrote: one tighter retry, then a fixed line', async () => {
    for (const raw of ['أهلاً! اقرا كتاب كويس.', '', '{"kind":"execute","calls":[{"tool":"propose_task_actions","args":{"summ', '{"kind":"greeting","reply":"كلام"}']) {
      prompts = [];
      reply = () => say(raw);
      expect((await send('ممكن تعمل مهمة أكلم أحمد')).result).toEqual({ provider: 'local', value: { text: REPHRASE } });
      const [first, second] = prompts.map(({ messages }) => messages.reduce((sum, { content }) => sum + content.length, 0));
      expect(prompts).toHaveLength(2);
      expect(second).toBeLessThanOrEqual(first);
    }
  });

  it('uses the second try when it is good', async () => {
    reply = () => prompts.length === 1 ? { error: 'invalid_json' }
      : say(JSON.stringify(execute({ tool: 'propose_task_actions', args: { taskActions: [{ operation: 'create', title: 'أكلم أحمد' }] } })));
    expect((await send('ممكن تعمل مهمة أكلم أحمد')).result).toMatchObject({ value: { pendingProposal: { taskActions: [{ title: 'أكلم أحمد' }] } } });
  });

  it.each(['عندي صداع اخد ايه', 'هل ينفع اخد الحديد مع الشاي', 'ينفع اخد البنادول على الريق'])(
    'answers "%s" with the fixed doctor line, not the model', async (text) => {
      expect((await send(text)).result).toEqual({ provider: 'local', value: { text: ASK_DOCTOR } });
      expect(prompts).toEqual([]);
    });

  it('cannot run anything after a negated command', async () => {
    await send('بلاش تفكرني بالدوا');
    expect(prompts.some(canRun)).toBe(false);
  });

  it.each([
    ['model_load_failed', 'الرام'], ['pack_not_ready', 'حزمة'], ['busy', 'رسالة تانية'], ['strange_code', 'strange_code'],
  ])('names the engine failure %s', async (error, words) => {
    reply = () => ({ error });
    const { result } = await send('ليه السما زرقا');
    expect(result).toMatchObject({ provider: 'local', value: { error: true, retryPrompt: 'ليه السما زرقا', text: expect.stringContaining(words) } });
  });

  it('leaves Auto alone: none and engine errors still go to Gemini', async () => {
    expect((await send('احكيلي حاجة حلوة', 'auto')).result).toMatchObject({ provider: 'cloud' });
    reply = () => ({ error: 'model_load_failed' });
    expect((await send('احكيلي حاجة حلوة', 'auto')).result).toMatchObject({ provider: 'cloud' });
  });
});

describe('local chat helpers', () => {
  it('recognizes only whole-message greetings', () => {
    expect(isCasualChat('ازيك يا باشا؟')).toBe(true);
    expect(isCasualChat('هاي سجل كوباية مية')).toBe(false);
  });

  it('remembers real exchanges only', () => {
    const row = (role: 'user' | 'model', text: string, extra: Partial<PersistedChatMessage> = {}): PersistedChatMessage =>
      ({ id: text, role, mode: 'chat', text, ...extra });
    expect(recentPairs([
      row('user', 'أ'), row('model', 'رد', { provider: 'local' }),
      row('user', 'ب'), row('model', 'ما قدرش يرد'),
      row('user', 'د'), row('model', 'سجّلت كوباية مية.', { provider: 'tier0' }),
      row('user', 'هـ'), row('model', REPHRASE, { provider: 'local' }),
      row('user', 'ج'), row('model', 'عطل', { provider: 'local', error: true }),
    ])).toEqual([{ user: 'أ', model: 'رد' }]);
  });
});
