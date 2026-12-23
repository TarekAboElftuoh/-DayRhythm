import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { routeTierZero } from '../router/aliasRouter';
import { getLocalBrain, llmTools } from './localBrain';
import { buildChatMessages, guardChatReply } from './localChat';
import { refreshLocalPacks } from './localPacks';
import { generateLocalRound } from './localProvider';
import { fakeEngine, NOW, state, TOMORROW, type Prompt } from './localTestState';
import { matchReadQuestion } from './readQuestion';

let prompts: Prompt[];
let output: object;
const context = { ...state, nowMs: NOW.getTime() };
const ask = (text: string) => getLocalBrain({ ...state, text, chat: [] })?.answer?.(new AbortController().signal);

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  output = { tool: 'none' };
  const engine = fakeEngine(() => ({ deltaText: JSON.stringify(output) }));
  prompts = engine.prompts;
  vi.stubGlobal('window', engine.window);
  await refreshLocalPacks();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it.each([
  'لو تقدر تضيف عادة قولي التفاصيل ال تعرف تحطها ل عادة',
  'لو تقدر تضيف عادة قولي التفاصيل ال انت محتجها مني ل عادة',
  'لو هتضيف عادة ايه التفاصيل ال انت محتجها مني ؟',
  'ممكن اعرف البيانات اللي انت محتاجها لعاده',
  'تقدر تضيف عادة', 'ازاي اضيف عاده', 'ينفع أضيف عادة؟',
])('answers from habit fields before any tool or chat for %s', async (text) => {
  const reply = await ask(text);
  expect(reply?.pendingProposal).toBeUndefined();
  expect(reply?.text).toMatch(/اسم العادة.*مدتها.*أيام التكرار.*الصيام\.\nمثال: ضيف عادة شرب مية بعد الفجر/u);
  expect(reply?.text).not.toMatch(/مكاف|تاريخ بداية|مرة في الأسبوع|الاستيقاظ/u);
  expect(routeTierZero(text, context)).toEqual({ kind: 'ask', text: reply?.text });
  expect(llmTools(text)).toEqual([]);
  expect(prompts).toHaveLength(0);
});

it.each(['تقدر تربط عادة ب صلاه ؟', 'اقدر اربط عاده بصلاة؟', 'ينفع أربط العادة بالصلاة'])(
  'answers prayer capability directly for %s', async (text) => {
    expect(matchReadQuestion(text, state, NOW.getTime())).toBeUndefined();
    const reply = await ask(text);
    expect(reply?.pendingProposal).toBeUndefined();
    expect(reply?.text).toMatch(/أربط العادة بعد الفجر.*قبل المغرب/u);
    expect(reply?.text).not.toContain('العادات النهارده');
    expect(prompts).toHaveLength(0);
  },
);

it.each(['عادات النهارده ايه؟', 'عندي عادات ايه'])('reads live habits for %s', async (text) => {
  expect((await ask(text))?.text).toContain('قراءة');
  expect(prompts).toHaveLength(0);
});

it.each([
  ['ايه الحقول لمهمة؟', 'الأولوية'], ['لو هتضيف منبه محتاج مني ايه', 'مهمة بميعاد'],
  ['تقدر تضيف حدث؟', 'وقت البداية'], ['قولي التفاصيل اللي محتاجها لدوا', 'مواعيد الجرعات'],
  ['ينفع تبدأ جلسة تركيز؟', 'بالدقايق'], ['تقدر تسجل مية؟', 'كوبايات'],
  ['ايه البيانات في الإعدادات', 'ميعاد النوم'],
])('uses real fields for %s', async (text, field) => {
  const reply = await ask(text);
  expect(reply?.pendingProposal).toBeUndefined();
  expect(reply?.text).toContain(field);
  expect(reply?.text).toContain('مثال: ');
  expect(prompts).toHaveLength(0);
});

it.each(['ضيف مهمة', 'ضيف عادة', 'ضيف دوا', 'ضيف حدث', 'ضيف منبه'])('clarifies %s', async (text) => {
  expect(await ask(text)).toEqual({ text: expect.stringMatching(/^محتاج أعرف.*؟$/u) });
  expect(prompts).toHaveLength(0);
});

it('repairs echoed command titles and overrides an invented wake anchor', async () => {
  const title = 'ضيف عادة شرب مية بعد الفجر';
  output = { tool: 'propose_habit_actions', args: { habitActions: [{ operation: 'add', title, anchor: 'after-wake' }] } };
  expect((await ask(title))?.pendingProposal).toMatchObject({
    status: 'pending', habitActions: [{ title: 'شرب مية', anchor: 'after-fajr' }],
  });
  const task = 'ممكن تضيف مهمة أكلم أحمد بكرة';
  output = { tool: 'propose_task_actions', args: { taskActions: [{ operation: 'create', title: task }] } };
  expect((await ask(task))?.pendingProposal).toMatchObject({
    status: 'pending', taskActions: [{ title: 'أكلم أحمد', scheduledDate: TOMORROW }],
  });
});

it.each(['ضيف عادة بعد الفجر', 'ضيف عادة قراءة'])('avoids missing details and invented anchors for %s', async (title) => {
  output = { tool: 'propose_habit_actions', args: { habitActions: [{ operation: 'add', title, anchor: 'after-wake' }] } };
  expect(await ask(title)).toEqual({ text: expect.stringContaining('محتاج أعرف') });
});

it('rejects parsed reads and writes for inquiries', async () => {
  for (const [tool, args] of [
    ['get_day', { dateIso: '2026-12-23' }], ['propose_habit_actions', { habitActions: [{ operation: 'add', title: 'قراءة' }] }],
  ] as const) {
    const round = await generateLocalRound({ context, text: 'تقدر تضيف عادة؟', tools: [tool], examples: [] },
      new AbortController().signal, async () => JSON.stringify({ tool, args }));
    expect(round.declined).toBe(true);
    expect(round.parts).toEqual([]);
  }
});

it.each(['ينفع تغير موقعي؟', 'تقدر تغير مدة الصلاة؟', 'اقدر اعدل صمت الفجر؟', 'تقدر تغير ميعاد الصلاة؟'])(
  'keeps protected settings read-only for %s', async (text) => {
    expect(await ask(text)).toEqual({ text: expect.stringContaining('للعرض بس') });
    expect(prompts).toHaveLength(0);
  },
);

it('rejects an unsupported prayer edge without silently moving the habit', async () => {
  expect((await ask('ينفع تربط عادة قبل الفجر؟'))?.text).toContain('مش متاح');
  output = { tool: 'propose_habit_actions', args: { habitActions: [{ operation: 'add', title: 'قراءة', anchor: 'after-fajr' }] } };
  expect(await ask('ضيف عادة قراءة قبل الفجر')).toEqual({ text: expect.stringContaining('محتاج أعرف') });
});

it('corrects the reward follow-up and trims only the broken tail', async () => {
  expect((await ask('ايه موضوع المكافأة دا ؟'))?.text).toContain('مفيش خانة مكافأة');
  expect(buildChatMessages({ ...context, history: [], text: 'وبعدين' })[0].content).toContain('مفيش مكافأة');
  expect(guardChatReply('', 'قولّي اسم العادة، إن حلّتها')).toBe('قولّي اسم العادة');
  expect(guardChatReply('', 'لو حلّتها قولّي')).toBe('لو حلّتها قولّي');
});
