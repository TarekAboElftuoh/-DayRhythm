import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PersistedChatMessage } from '../../types/dayrhythm';
import type { AiProviderMode } from '../providerMode';
import { AI_EVENTS, type AiLlmChunk, type AiOpArgs } from '../native/aiBridgeTypes';
import { routeProviderTurn } from '../providerRouter';
import { getAction } from '../registry';
import { isCasualChat } from '../router/greetings';
import { classifyLane } from '../router/laneIntent';
import { getLocalBrain } from './localBrain';
import { ASK_DOCTOR, EXAMPLES, guardChatReply, parseChatReply, recentPairs, REPHRASE, REPLY_ENVELOPE } from './localChat';
import { laneForLocal } from './localLane';
import { refreshLocalPacks } from './localPacks';

type Prompt = AiOpArgs['llm.prompt'];
const isTool = (prompt: Prompt) => 'oneOf' in prompt.jsonSchema;
const say = (deltaText: string): Partial<AiLlmChunk> => ({ deltaText, finishReason: 'stop' });
const NONE = say('{"tool":"none"}');

let prompts: Prompt[];
let platform: 'windows' | 'android';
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
  platform = 'windows';
  reply = (prompt) => isTool(prompt) ? NONE : say('أهلاً بيك!');
  const win = new EventTarget();
  const emit = (name: string, detail: unknown) => queueMicrotask(() => win.dispatchEvent(new CustomEvent(name, { detail })));
  vi.stubGlobal('window', Object.assign(win, { DayRhythmAi: { postMessage: (raw: string) => {
    const message = JSON.parse(raw);
    if (message.op === 'caps') emit(AI_EVENTS.caps, {
      v: 1, platform, engines: { llm: true, embed: false, stt: false, voiceprint: false },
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

  it('uses one free-chat prompt and no tool schema for plain talk', async () => {
    await send('ليه السما زرقا');
    expect(prompts).toHaveLength(1);
    expect(prompts[0].jsonSchema).toEqual({});
    expect(prompts[0]).toMatchObject({ temperature: 0.65, top_p: 0.9, repeat_penalty: 1.12 });
    expect(prompts[0].messages.at(-1)).toEqual({ role: 'user', content: 'ليه السما زرقا' });
    expect(prompts[0].messages[0].content).not.toMatch(/صديق|صاحب/u);
  });

  it('answers a complaint instead of asking for internet', async () => {
    const { result, lane } = await send('لاء يعني ايه مقدرش يرد لازم يرد');
    expect(lane).toBe('chat');
    expect(result).toMatchObject({ provider: 'local', value: { text: 'أهلاً بيك!' } });
  });

  it('chats after tool routing says none', async () => {
    const { result } = await send('احكيلي حاجة حلوة');
    expect(prompts.map(isTool)).toEqual([true, false]);
    expect(result).toMatchObject({ provider: 'local', value: { text: 'أهلاً بيك!' } });
  });

  it.each(['سعر الدولار النهارده', 'آخر أخبار مصر', 'الجو عامل ايه بكرة', 'الطقس النهارده', 'مين كسب ماتش امبارح', 'ابحث عن تاريخ القاهرة', 'أقرب صيدلية'])(
    'still needs internet for "%s"', async (text) => {
      expect((await send(text)).result).toEqual({ unavailable: 'internet' });
      expect(prompts).toEqual([]);
    });

  it.each(['يعني إيه صيام متقطع', 'أخبارك إيه', 'إيه الأخبار؟', 'أنا في الجو ده بزهق', 'إيه عاصمة كندا',
    'ممكن تضيف مهمة أشوف سعر الغسالة', 'فكرني أشيك على الطقس', 'الجو النهارده حلو أوي', 'بشرب قهوة هنا'])(
    'keeps "%s" on the device', async (text) => expect((await send(text)).lane).toBe('chat'));

  it('asks to rephrase, without free chat, when the chosen tool has nothing to work with', async () => {
    const args = Object.fromEntries((getAction('get_day')?.schema.required as string[] ?? []).map((key) => [key, '2026-12-23']));
    reply = () => say(JSON.stringify({ tool: 'get_day', args }));
    const { result } = await send('بص على يومي');
    expect(prompts.map(isTool)).toEqual([true]);
    expect(result).toMatchObject({ provider: 'local', value: { text: REPHRASE } });
  });

  it.each([
    '{"tool":"propose_task_actions","args":{"taskActions":[{"operation":"create"}]}}',
    '{"tool":"propose_task_actions","args":{"summ',
  ])('does not mistake broken tool output for small talk: %s', async (raw) => {
    reply = () => say(raw);
    expect((await send('ممكن تعمل مهمة')).result).toEqual({ provider: 'local', value: { text: REPHRASE } });
    expect(prompts.map(isTool)).toEqual([true]);
  });

  it.each(['عندي صداع اخد ايه', 'هل ينفع اخد الحديد مع الشاي', 'ينفع اخد البنادول على الريق'])(
    'answers "%s" with the fixed doctor line, not the model', async (text) => {
      expect((await send(text)).result).toEqual({ provider: 'local', value: { text: ASK_DOCTOR } });
      expect(prompts.filter((prompt) => !isTool(prompt))).toEqual([]);
    });

  it('replaces a free-chat promise after a negated command', async () => {
    reply = () => say('حاضر، لغيتها ومش هفكرك تاني.');
    expect((await send('بلاش تفكرني بالدوا')).result).toEqual({ provider: 'local', value: { text: REPHRASE } });
  });

  it.each([
    ['model_load_failed', 'الرام'], ['pack_not_ready', 'حزمة'], ['busy', 'رسالة تانية'], ['strange_code', 'strange_code'],
  ])('names the engine failure %s', async (error, words) => {
    reply = () => ({ error });
    const { result } = await send('ليه السما زرقا');
    expect(result).toMatchObject({ provider: 'local', value: { error: true, retryPrompt: 'ليه السما زرقا', text: expect.stringContaining(words) } });
  });

  it('wraps the Android reply in an envelope, because that engine only returns JSON', async () => {
    platform = 'android';
    reply = () => say('{"reply": "أهلاً \\"يسطا\\""}');
    const { result } = await send('ليه السما زرقا');
    expect(prompts[0].jsonSchema).toEqual(REPLY_ENVELOPE);
    expect(result).toMatchObject({ value: { text: 'أهلاً "يسطا"' } });
  });

  it('leaves Auto alone: none and engine errors still go to Gemini', async () => {
    expect((await send('احكيلي حاجة حلوة', 'auto')).result).toMatchObject({ provider: 'cloud' });
    reply = () => ({ error: 'model_load_failed' });
    expect((await send('احكيلي حاجة حلوة', 'auto')).result).toMatchObject({ provider: 'cloud' });
    expect(prompts.every(isTool)).toBe(true);
  });
});

describe('local chat helpers', () => {
  it('teaches only replies the guards would let through', () => {
    for (const { user, model } of EXAMPLES) expect(guardChatReply(user, model)).toBe(model);
  });

  it('recognizes only whole-message greetings', () => {
    expect(isCasualChat('ازيك يا باشا؟')).toBe(true);
    expect(isCasualChat('هاي سجل كوباية مية')).toBe(false);
  });

  it('keeps the text of a cut-off envelope and rejects anything else', () => {
    expect(parseChatReply('{"reply":"نص رد', true)).toBe('نص رد');
    expect(parseChatReply('[]', true)).toBe('');
  });

  it.each(['أنا هتذكرها لكِ في الجدول.', 'تمام، ضفتها!', 'هفكرك بكرة الصبح', 'تم تسجيل المهمة', 'وهصحيك الساعة سبعة'])(
    'never shows the false claim "%s"', (text) => expect(guardChatReply('ضيفلي مهمة بكره', text)).toBe(REPHRASE));

  it.each(['أيوه يسطا، معاك. محتاج إيه؟', 'مش هضيف حاجة من غير أمر واضح.', 'ذاكر 25 دقيقة وريّح 5.', 'ما سجلتش حاجة لسه.', 'اشرب مية كتير في اليوم.'])(
    'leaves "%s" as it is', (text) => expect(guardChatReply('ازيك', text)).toBe(text));

  it('never shows a medicine dose', () => {
    expect(guardChatReply('اخد كام حباية بنادول', 'خد حبتين كل 6 ساعات')).toBe(ASK_DOCTOR);
    expect(guardChatReply('عندي صداع', 'خد بنادول 500 مجم')).toBe(ASK_DOCTOR);
    expect(guardChatReply('اخد كام حباية بنادول', 'اسأل دكتور أو صيدلي.')).toBe('اسأل دكتور أو صيدلي.');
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
