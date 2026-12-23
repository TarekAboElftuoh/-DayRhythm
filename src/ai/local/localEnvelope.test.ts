import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAction } from '../registry';
import { routeTierZero } from '../router/aliasRouter';
import { replyToCommand, type LocalReply } from '../router/localReply';
import { tierZeroTurn } from '../router/multiIntent';
import { classifyLane } from '../router/laneIntent';
import { HELP, HELP_TOPICS, renderHelp } from './appHelpKb';
import { getLocalBrain } from './localBrain';
import { clarifyIsReal, ENTITIES, MISSING, renderClarify } from './localClarify';
import { buildEnvelopeSchema, kindsFor, parseEnvelope, SCOPES } from './localEnvelope';
import { laneForLocal } from './localLane';
import { refreshLocalPacks } from './localPacks';
import { MAX_PROMPT_CHARS } from './localPrompt';
import { UNSUPPORTED } from './localReplies';
import { execute, fakeEngine, NOW, state, TOMORROW, type Prompt } from './localTestState';
import { chooseTools } from './localTools';
import { readWhen } from './localWhen';

let prompts: Prompt[];
let output: (prompt: Prompt) => object;
const task = (title: string) => ({ tool: 'propose_task_actions', args: { taskActions: [{ operation: 'create', title }] } });
const habit = (title: string, extra: object = {}) => ({ tool: 'propose_habit_actions', args: { habitActions: [{ operation: 'add', title, ...extra }] } });

/** Lane, then Tier-0, then the brain: the order the chat controller uses in Local mode. */
async function send(text: string): Promise<LocalReply | undefined> {
  expect(laneForLocal(text, classifyLane(text))).toBe('chat');
  const tierZero = (part: string) => {
    const hit = routeTierZero(part, { nowMs: NOW.getTime(), timeZone: state.timeZone });
    return hit.kind === 'miss' ? undefined : hit.kind === 'ask' ? { text: hit.text } : replyToCommand(hit.command, state.day, undefined);
  };
  return tierZeroTurn(text, tierZero)
    ?? getLocalBrain({ ...state, text, chat: [], tierZero })?.answer?.(new AbortController().signal);
}

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  output = () => ({ kind: 'unsupported' });
  const engine = fakeEngine((prompt) => ({ deltaText: JSON.stringify(output(prompt)) }));
  prompts = engine.prompts;
  vi.stubGlobal('window', engine.window);
  await refreshLocalPacks();
});
afterEach(() => {
  for (const { jsonSchema, messages } of prompts) {
    expect(Object.keys(jsonSchema)).toContain('oneOf');
    expect(JSON.stringify(jsonSchema).length).toBeLessThanOrEqual(16_384);
    expect(messages.reduce((sum, { content }) => sum + content.length, 0)).toBeLessThanOrEqual(MAX_PROMPT_CHARS);
  }
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('messages that broke before', () => {
  // The model would try to run something here, so only code can keep these safe.
  beforeEach(() => { output = () => execute(habit('قراءة', { anchor: 'after-wake' })); });

  it.each(['ايه الاخبار ؟', 'وانت ايه الاخبار ؟', 'ازيك', 'صباح الخير'])('greets back on "%s"', async (text) => {
    const reply = await send(text);
    expect(reply?.text).toMatch(/الحمد لله|صباح/u);
    expect(reply?.text).not.toMatch(/أخبار مصر|إنترنت/u);
    expect(prompts).toEqual([]);
  });

  it.each([
    ['تقدر تعمل ايه بالتفصيل', 'overview'],
    ['كتاب ايه و مذاكره ايه بقولك بتقدر تعمل ايه اقولك تعملو ؟', 'overview'],
    ['بقولك بتقدر تعمل ايه اقولك تعملو؟', 'overview'],
    ['لو تقدر تضيف عادة قولي التفاصيل ال تعرف تحطها ل عادة', 'habits'],
    ['لو هتضيف عادة ايه التفاصيل ال انت محتجها مني ؟', 'habits'],
    ['تقدر تربط عادة ب صلاه ؟', 'habit_prayer_link'],
    ['هل العادة بتتربط بالصلاة', 'habit_prayer_link'],
    ['تقدر تضيف مهمة متكررة كل يوم', 'tasks'],
    ['ينفع أضيف مهمة وأحدد لها ميعاد بكرة', 'tasks'],
  ] as const)('answers "%s" with the %s help', async (text, topic) => {
    expect(await send(text)).toEqual({ text: renderHelp(topic) });
    // The same holds without Tier-0 in front.
    expect(await getLocalBrain({ ...state, text, chat: [] })?.answer?.(new AbortController().signal)).toEqual({ text: renderHelp(topic) });
    expect(prompts).toEqual([]);
  });

  it('still reads today\'s real habits', async () => {
    const reply = await send('عادات النهارده ايه؟');
    for (const name of ['قراءة', 'أذكار']) expect(reply?.text).toContain(name);
    expect(prompts).toEqual([]);
  });

  it.each([['ضيف عادة', 'اسم العادة'], ['ضيف مهمة', 'اسم المهمة'], ['عايزك تضيف عادة', 'اسم العادة'], ['ضيفلي مهمة لو سمحت', 'اسم المهمة']])('asks for the name on "%s"', async (text, words) => {
    expect(await send(text)).toEqual({ text: `محتاج أعرف ${words} إيه؟` });
    expect(prompts).toEqual([]);
  });
});

describe('concrete commands become exact cards', () => {
  it('links the habit to the prayer the user named', async () => {
    output = () => execute(habit('شرب مية', { anchor: 'after-wake' }));
    expect((await send('ضيف عادة شرب مية بعد الفجر'))?.pendingProposal).toMatchObject({
      status: 'pending', habitActions: [{ operation: 'add', title: 'شرب مية', anchor: 'after-fajr' }],
    });
  });

  it.each(['ممكن تضيف مهمة أكلم أحمد بكرة', 'تقدر تضيف مهمة أكلم أحمد بكرة'])('dates "%s"', async (text) => {
    output = () => execute(task('أكلم أحمد'));
    expect((await send(text))?.pendingProposal).toMatchObject({ taskActions: [{ title: 'أكلم أحمد', scheduledDate: TOMORROW }] });
  });

  it('sets an alarm and one cup without the model', async () => {
    expect((await send('صحيني الساعة 7 الصبح'))?.pendingProposal?.taskActions?.[0]).toMatchObject({ scheduledTime: '07:00', scheduledDate: TOMORROW });
    expect((await send('شربت كوباية'))?.pendingProposal?.hydrationActions).toEqual([{ operation: 'add_cups', cups: 1 }]);
    expect(prompts).toEqual([]);
  });

  it('takes a polite wake-up request as a command', async () => {
    output = () => execute(task('منبه'));
    expect((await send('تقدر تصحيني الساعة 7 الصبح'))?.pendingProposal?.taskActions?.[0]).toMatchObject({ title: 'منبه', scheduledTime: '07:00', scheduledDate: TOMORROW });
  });

  it('makes two cards from two commands', async () => {
    output = () => execute(task('أكلم أحمد'));
    const reply = await send('ممكن تضيف مهمة أكلم أحمد بكرة وكمان صحيني الساعة 7 الصبح');
    expect(reply?.pendingProposal?.taskActions?.[0]).toMatchObject({ title: 'أكلم أحمد', scheduledDate: TOMORROW });
    expect(reply?.more?.[0].pendingProposal?.taskActions?.[0]).toMatchObject({ scheduledTime: '07:00' });
  });
});

describe('two calls from one unsplit message', () => {
  const both = 'ممكن تضيف مهمة أشتري لبن وكمان تضيف مهمة أكلم ماما؟';
  it('keeps each title with its own card', async () => {
    output = () => execute(task('أشتري لبن'), task('أكلم ماما'));
    const reply = await send(both);
    expect([reply, ...reply?.more ?? []].map((card) => card?.pendingProposal?.taskActions?.[0].title)).toEqual(['أشتري لبن', 'أكلم ماما']);
  });
  it('drops both when one title was invented', async () => {
    output = () => execute(task('أشتري لبن'), task('أحجز طيارة'));
    expect((await send(both))?.pendingProposal).toBeUndefined();
  });
  it('asks for one at a time when a day could belong to either', async () => {
    output = () => execute(task('أشتري لبن'), task('أكلم ماما'));
    expect(await send(both.replace('؟', ' بكرة؟'))).toEqual({ text: expect.stringContaining('كل طلب في رسالة لوحده') });
  });
});

describe('envelope rules', () => {
  it('limits the kinds in code', () => {
    expect(kindsFor([])).not.toContain('execute');
    expect(kindsFor(['propose_task_actions'], true)).toEqual(['execute', 'clarify']);
    expect(chooseTools('ضيف عادة شرب مية بعد الفجر')).toMatchObject({ tools: ['propose_habit_actions'], certain: true });
  });

  it('accepts one exact envelope and nothing else', () => {
    const schema = buildEnvelopeSchema(['propose_task_actions'], kindsFor(['propose_task_actions']));
    expect(parseEnvelope(JSON.stringify(execute(task('أ'))), schema)?.kind).toBe('execute');
    for (const bad of [execute(), execute(task('أ'), task('ب')), execute(habit('أ')), { kind: 'read_data', scope: 'news' },
      { kind: 'app_help', topic: 'books' }, { kind: 'greeting', text: 'هاي' }, task('أ')]) {
      expect(parseEnvelope(JSON.stringify(bad), schema)).toBeUndefined();
    }
  });

  it('does not repeat a question the user already answered', async () => {
    output = () => prompts.length === 1 ? { kind: 'clarify', targetEntity: 'task', missingField: 'name' } : execute(task('أكلم أحمد'));
    expect((await send('ممكن تضيف مهمة أكلم أحمد'))?.pendingProposal?.taskActions?.[0].title).toBe('أكلم أحمد');
    expect(JSON.stringify(prompts[1].jsonSchema)).not.toContain('"clarify"');
  });

  it('never asks a needless question about a complete command, whichever one the model picks', async () => {
    const commands: Array<[string, ReturnType<typeof execute>, object]> = [
      ['ممكن تضيف مهمة أكلم أحمد بكرة', execute(task('أكلم أحمد')), { taskActions: [{ title: 'أكلم أحمد', scheduledDate: TOMORROW }] }],
      ['ممكن تصحيني الساعة 7 الصبح', execute(task('منبه')), { taskActions: [{ title: 'منبه', scheduledTime: '07:00' }] }],
      ['ضيف عادة شرب مية بعد الفجر', execute(habit('شرب مية')), { habitActions: [{ title: 'شرب مية', anchor: 'after-fajr' }] }],
      ['ضيف عادة تمارين الصبح', execute(habit('تمارين', { anchor: 'after-wake' })), { habitActions: [{ title: 'تمارين', anchor: 'after-wake' }] }],
      ['ممكن تسجل كوباية مية', execute({ tool: 'propose_hydration_actions', args: { hydrationActions: [{ operation: 'add_cups', cups: 1 }] } }),
        { hydrationActions: [{ operation: 'add_cups', cups: 1 }] }],
      ['امسح مهمة مراجعة العقد', execute({ tool: 'propose_task_actions', args: { taskActions: [{ operation: 'delete', title: 'مراجعة العقد' }] } }),
        { taskActions: [{ operation: 'delete', taskId: 'task-doc' }] }],
    ];
    for (const [text, good, card] of commands) for (const targetEntity of ENTITIES) for (const missingField of MISSING) {
      prompts.length = 0;
      output = () => prompts.length === 1 ? { kind: 'clarify', targetEntity, missingField } : good;
      const brain = getLocalBrain({ ...state, text, chat: [] });
      expect((await brain?.answer?.(new AbortController().signal))?.pendingProposal, `${text} ${targetEntity}/${missingField}`).toMatchObject(card);
    }
  });

  it('asks for every dose time of a new medicine', async () => {
    output = () => ({ kind: 'clarify', targetEntity: 'med', missingField: 'dose_times' });
    expect((await send('ضيف دوا أوميجا'))?.text).toMatch(/^محتاج أعرف مواعيد كل الجرعات/u);
    const said = 'ضيف دوا أوميجا الساعة 9 الصبح';
    expect(clarifyIsReal({ targetEntity: 'med', missingField: 'dose_times' }, said, readWhen(said, state, NOW.getTime()))).toBe(false);
  });

  it('words every question so the next message can complete it', () => {
    for (const targetEntity of ENTITIES) for (const missingField of MISSING) {
      expect(renderClarify({ targetEntity, missingField })).toMatch(/^محتاج أعرف .+[^؟]؟$/u);
    }
  });

  it('answers every read scope from live state', async () => {
    const shown = { today: 'دفع فاتورة النت', tomorrow: 'اجتماع الشغل', tasks: 'مراجعة العقد', habits: 'قراءة', meds: 'كونكور',
      water: '3 من 9', prayers: 'الفجر', focus: 'مافيش جلسة تركيز', schedule: 'دفع فاتورة النت' };
    for (const scope of SCOPES) {
      output = () => ({ kind: 'read_data', scope });
      expect((await send('احكيلي حاجة حلوة'))?.text, scope).toContain(shown[scope]);
    }
  });

  it('says honestly that advice is outside the app', async () => {
    expect(await send('زهقان اوي')).toEqual({ text: UNSUPPORTED });
  });
});

describe('knowledge base', () => {
  it.each(Object.entries(HELP))('%s names only fields its tool really has', (_, { tool, fields, text }) => {
    const schema = tool ? JSON.stringify(getAction(tool)?.schema) : '';
    if (tool) expect(getAction(tool)).toBeDefined();
    for (const field of fields) expect(schema).toContain(`"${field}"`);
    expect(text).not.toMatch(/مكاف|الاستيقاظ/u);
  });

  it('covers every topic the model may pick with an example that is not read as a question about the app', () => {
    for (const topic of HELP_TOPICS) {
      expect(HELP[topic].text.length).toBeGreaterThan(20);
      expect(routeTierZero(HELP[topic].example, { nowMs: NOW.getTime(), timeZone: state.timeZone })).not.toMatchObject({ kind: 'ask' });
    }
  });
});
