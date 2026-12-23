import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { countProposalItems } from '../../services/geminiSanitizer/proposalPayload';
import { getLocalBrain } from './localBrain';
import { refreshLocalPacks } from './localPacks';
import { LOCAL_LLM_TOOLS } from './toolJsonSchema';
import { execute, fakeEngine, NOW, state, TODAY, TOMORROW, type Prompt } from './localTestState';
import type { LocalState } from './liveState';

let prompts: Prompt[];
let output: object;

/** The model's raw call goes in; what the user would see comes out. */
async function ask(text: string, tool: string, args: object, live: LocalState = state) {
  output = execute({ tool, args });
  const reply = await getLocalBrain({ ...live, text, chat: [] })?.answer?.(new AbortController().signal);
  return { text: reply?.text, card: reply?.pendingProposal };
}
const task = (item: object) => ['propose_task_actions', { taskActions: [item] }] as const;
const event = (item: object) => ['propose_calendar_actions', { actions: [item] }] as const;

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  const engine = fakeEngine(() => ({ deltaText: JSON.stringify(output) }));
  prompts = engine.prompts;
  vi.stubGlobal('window', engine.window);
  await refreshLocalPacks();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('details survive a careless model', () => {
  it('puts tomorrow on the card although the model dropped it', async () => {
    const { card } = await ask('ممكن تضيف مهمة أكلم أحمد بكرة', ...task({ operation: 'create', title: 'أكلم أحمد' }));
    expect(card).toMatchObject({ status: 'pending', taskActions: [{ operation: 'create', title: 'أكلم أحمد', scheduledDate: TOMORROW, dueDateIso: TOMORROW }] });
    expect(card?.summaryAr).toContain('أكلم أحمد');
    expect(card?.summaryAr).toContain('بكرة، الخميس 24 ديسمبر');
  });

  it('keeps day, hour, list and length, and drops what nobody said', async () => {
    const { card } = await ask('ممكن تضيف مهمة أسلم التقرير بعد بكرة الساعة 8 بالليل في قائمة الشغل لمدة نص ساعة',
      ...task({ operation: 'create', title: 'أسلم التقرير بعد بكرة', scheduledDate: '2026-12-24', scheduledTime: '08:00' }));
    expect(card?.taskActions).toEqual([{
      operation: 'create', title: 'أسلم التقرير', scheduledDate: '2026-12-25', dueDateIso: '2026-12-25', scheduledTime: '20:00',
      durationMin: 30, taskListId: 'شغل',
    }]);
    expect(card?.summaryAr).toMatch(/الجمعة 25 ديسمبر.*08:00.*م.*30 دقيقة.*«شغل»/u);
  });

  it.each([
    ['ممكن تضيف مهمة أدفع القسط يوم 5 يناير', { scheduledDate: '2027-01-05' }],
    ['ممكن تضيف مهمة أكلم البنك بعد 3 أيام', { scheduledDate: '2026-12-26' }],
    ['ممكن تضيف مهمة أكلم البنك يوم الاتنين', { scheduledDate: '2026-12-28' }],
    ['ممكن تضيف مهمة أدفع الكهربا كل خميس', { scheduledDate: TOMORROW, recurrence: { freq: 'weekly', interval: 1, byWeekday: [4] } }],
    ['ممكن تضيف مهمة أكلم ماما بعد المغرب', { prayerAnchor: { ref: 'maghrib', edge: 'after', offsetMin: 0 }, scheduledDate: TODAY }],
    ['ممكن تفكرني أشرب الدوا الساعة 2 بالليل', { scheduledTime: '02:00', scheduledDate: TOMORROW }],
    ['ممكن تضيف مهمة تسليم الورق ليوم السبت', { scheduledDate: '2026-12-26' }],
    ['ممكن تضيف مهمة أكلم سارة لبكرة', { scheduledDate: TOMORROW }],
    ['ممكن تضيف مهمة الغسيل للجمعة', { scheduledDate: '2026-12-25' }],
    ['ممكن تضيف مهمة ضروري أكلم المحامي', { priority: 'high' }],
  ])('reads "%s"', async (text, expected) => {
    const live = { ...state, settingsSnapshot: undefined };
    expect((await ask(text, ...task({ operation: 'create', title: 'أكلم' }), live)).card?.taskActions?.[0]).toMatchObject(expected);
  });

  it('never invents a day or an hour', async () => {
    const { card } = await ask('ممكن تضيف مهمة أشتري لبن', ...task({
      operation: 'create', title: 'أشتري لبن', scheduledDate: TOMORROW, scheduledTime: '14:30', durationMin: 30 }));
    expect(card?.taskActions).toEqual([{ operation: 'create', title: 'أشتري لبن' }]);
  });

  it('asks instead of guessing morning or night, or a missing hour', async () => {
    const vague = await ask('احجزلي ميعاد مع الدكتور بكرة الساعة 8', ...event({ operation: 'create', title: 'ميعاد مع الدكتور', startTime24: '08:00' }));
    expect(vague).toEqual({ text: 'الساعة 8 الصبح ولا بالليل؟', card: undefined });
    const hourless = await ask('احجزلي ميعاد مع الدكتور بكرة', ...event({ operation: 'create', title: 'ميعاد مع الدكتور', startTime24: '00:00' }));
    expect(hourless).toEqual({ text: 'محتاج أعرف الميعاد الساعة كام؟', card: undefined });
  });

  it('keeps two tasks from one message', async () => {
    const { card } = await ask('ممكن تضيف مهمتين أشتري عيش وأكلم ماما', 'propose_task_actions',
      { taskActions: [{ operation: 'create', title: 'أشتري عيش' }, { operation: 'create', title: 'أكلم ماما' }, { operation: 'create', title: 'أكلم ماما' }] });
    expect(card?.taskActions?.map((item) => item.title)).toEqual(['أشتري عيش', 'أكلم ماما']);
  });
});

describe('edits hit the real item', () => {
  it('offers a pending move for the task and list the user named without a model call', async () => {
    const { card, text } = await ask('انقل مهمة دفع فاتورة النت لقائمة الشغل',
      ...task({ operation: 'update', title: 'مراجعة العقد', taskId: 't2', taskListId: 'بيت' }));
    expect(card).toMatchObject({
      status: 'pending', summaryAr: 'نقل مهمة «دفع فاتورة النت» إلى قائمة «شغل»',
      taskActions: [{ operation: 'update', title: 'دفع فاتورة النت', taskId: 'task-net', taskListId: 'شغل' }],
    });
    expect(text).toContain('توافق');
    expect(prompts).toEqual([]);
  });

  it('uses the task tool for an implicit list move and resolves a multi-word destination', async () => {
    const tasks = [...state.tasks, { ...state.tasks[1], id: 'house-task', title: 'شراء لبن', listId: 'شغل البيت' }];
    const { card } = await ask('انقل مهمة شراء لبن لشغل البيت',
      ...task({ operation: 'update', title: 'شراء لبن', taskId: 't3', taskListId: 'شغل البيت' }), { ...state, tasks });
    expect(prompts).toHaveLength(1);
    expect(card?.taskActions).toEqual([{ operation: 'update', title: 'شراء لبن', taskId: 'house-task', taskListId: 'شغل البيت' }]);
  });

  it.each([
    ['انقل مهمة دفع فاتورة النت لقائمة شغل', 'في أنهي قائمة'],
    ['انقل مهمة مش موجودة لقائمة الشغل', 'اسم المهمة'],
    ['انقل مهمة مراجعة العقد لقائمة النادي', 'اسم القائمة'],
    ['انقل مهمة مراجعة العقد لقائمة مشاريع', 'اسم القائمة'],
    ['انقل مهمة مراجعة العقد لقائمة', 'اسم القائمة'],
  ])('asks for clarification on "%s" despite a model pick', async (text, question) => {
    const tasks = [...state.tasks,
      { ...state.tasks[0], id: 'duplicate', listId: 'عام' },
      { ...state.tasks[1], id: 'projects', listId: 'مشاريع', title: 'إرسال العرض' },
      { ...state.tasks[1], id: 'the-projects', listId: 'المشاريع', title: 'عرض السعر' }];
    const reply = await ask(text, ...task({ operation: 'update', title: 'مراجعة العقد', taskId: 't2', taskListId: 'شغل' }), { ...state, tasks });
    expect(reply.card).toBeUndefined();
    expect(reply.text).toContain(question);
  });

  it('sends short codes to the model and maps them back to stored ids', async () => {
    const { card } = await ask('خلصت مهمة فاتورة النت', ...task({ operation: 'complete', title: 'فاتورة', taskId: 't1' }));
    const live = prompts[0].messages.at(-1)?.content ?? '';
    expect(live).toContain('t1=دفع فاتورة النت');
    expect(live).not.toContain('task-net');
    expect(card?.taskActions).toEqual([{ operation: 'complete', title: 'دفع فاتورة النت', taskId: 'task-net' }]);
  });

  it('trusts the name the user said over a wrong code', async () => {
    const { card } = await ask('امسح مهمة مراجعة العقد', ...task({ operation: 'delete', title: 'مهمة', taskId: 't1' }));
    expect(card?.taskActions?.[0]).toMatchObject({ taskId: 'task-doc', title: 'مراجعة العقد' });
  });

  it('asks which one when two names fit, and says so when none does', async () => {
    const two = await ask('امسح مهمة المراجعة', ...task({ operation: 'delete', title: 'مراجعة' }));
    expect(two.card).toBeUndefined();
    expect(two.text).toMatch(/^تقصد «مراجعة العقد» ولا «مراجعة الميزانية»؟$/u);
    const none = await ask('امسح مهمة السباكة', ...task({ operation: 'delete', title: 'السباكة' }));
    expect(none.card).toBeUndefined();
    expect(none.text).toContain('مش لاقي');
  });

  it('moves an appointment with its day, length and calendar intact', async () => {
    const { card } = await ask('أجل كشف الأسنان ساعة', ...event({ operation: 'update', title: 'كشف', eventId: 'e2', startTime24: '05:00' }));
    expect(card?.actions).toEqual([{
      operation: 'update', title: 'كشف الأسنان', eventId: 'gcal-2', calendarId: 'work-cal', dateIso: '2026-12-26', startTime24: '19:00', durationMinutes: 30,
    }]);
  });

  it('never lets one new time erase the other doses of a medicine', async () => {
    const twice = { ...state, medications: [{ ...state.medications[0], times24: ['09:00', '21:00'] }] };
    const change = (times: object) => ['propose_medication_actions', { medicationActions: [{ operation: 'update', name: 'كونكور', medicationId: 'm1', ...times }] }] as const;
    const one = await ask('غير ميعاد كونكور للساعة 10 الصبح', ...change({ time24: '10:00' }), twice);
    expect(one.card).toBeUndefined();
    expect(one.text).toContain('09:00');
    const both = await ask('غير مواعيد كونكور للساعة 10 الصبح و10 بالليل', ...change({ times24: ['10:00', '22:00'] }), twice);
    expect(both.card?.medicationActions?.[0]).toMatchObject({ medicationId: 'med-1', times24: ['10:00', '22:00'] });
  });

  it('explains a refused slot instead of dropping it', async () => {
    const { text, card } = await ask('انقل اجتماع الشغل للساعة 3 الفجر', ...event({ operation: 'update', title: 'اجتماع الشغل', eventId: 'e1' }));
    expect(card).toBeUndefined();
    expect(text).toContain('ما ينفعش أحط ده في الوقت ده');
  });

  it('does not untick a habit that is already done', async () => {
    const { text, card } = await ask('علم على عادة الأذكار إنها خلصت', 'propose_habit_actions', { habitActions: [{ operation: 'toggle_today', title: 'أذكار', habitId: 'h3' }] });
    expect(card).toBeUndefined();
    expect(text).toContain('أذكار');
  });
});

describe('every change waits for approval', () => {
  const CASES: Array<[string, string, object, string]> = [
    ['ممكن تضيف ميعاد مع المحاسب بكرة الساعة 12:30', 'propose_calendar_actions', { actions: [{ operation: 'create', title: 'ميعاد مع المحاسب' }] }, 'بكرة، الخميس 24 ديسمبر'],
    ['ممكن تضيف مهمة أشتري لبن', 'propose_task_actions', { taskActions: [{ operation: 'create', title: 'أشتري لبن' }] }, 'أشتري لبن'],
    ['ضيف دوا أوميجا الساعة 9 بالليل', 'propose_medication_actions', { medicationActions: [{ operation: 'add', name: 'أوميجا' }] }, '09:00'],
    ['سجل جلسة رسم 40 دقيقة', 'propose_creative_actions', { creativeActions: [{ operation: 'log_session', name: 'رسم', activityId: 'c1' }] }, 'رسم'],
    ['وقف عادة القراءة شوية', 'propose_habit_actions', { habitActions: [{ operation: 'pause', title: 'قراءة', habitId: 'h1' }] }, 'إيقاف مؤقت لعادة «قراءة»'],
    ['سجل كوبايتين مية', 'propose_hydration_actions', { hydrationActions: [{ operation: 'add_cups', cups: 5 }] }, 'كوبايتين مية'],
    ['ابدأ جلسة مذاكرة 40 دقيقة', 'propose_focus_actions', { focusActions: [{ operation: 'start', minutes: 25 }] }, '40 دقيقة'],
    ['أجل المنبه 10 دقايق', 'propose_alarm_actions', { alarmActions: [{ operation: 'snooze_active' }] }, 'تأجيل التنبيه الشغال 10 دقيقة'],
    ['اقفل درع الشاشة', 'propose_shield_actions', { shieldActions: [{ operation: 'disable' }] }, 'إيقاف درع الشاشة'],
    ['أجل ترويق الأوضة 3 أيام', 'propose_ritual_actions', { ritualActions: [{ operation: 'postpone', ritualId: 'room_weekly', days: 9 }] }, 'تأجيل تنضيف الأوضة 3 يوم'],
    ['افتكر إني مش بحب القهوة', 'propose_memory_actions', { memoryActions: [{ operation: 'update', memoryId: 'r1', category: 'general', ruleText: 'مش بحب القهوة' }] }, 'حفظ في الذاكرة: «مش بحب القهوة»'],
    ['خلي حد شحن البطارية 85', 'update_app_settings', { patch: { phoneChargeLimitPct: 85 } }, 'من 80% إلى 85%'],
  ];

  it('covers every write tool', () => {
    const writes = [...LOCAL_LLM_TOOLS].filter((tool) => !tool.startsWith('get_') && tool !== 'search_memory');
    expect(new Set(CASES.map(([, tool]) => tool))).toEqual(new Set(writes));
  });

  it.each(CASES)('%s', async (text, tool, args, summary) => {
    const ringing = { ...state, day: { ...state.day!, runtime: { ...state.day!.runtime, activeAlert: { occurrenceKey: 'water-1', title: 'مية' } } } };
    const reply = await ask(text, tool, args, ringing);
    expect(reply.card?.status).toBe('pending');
    expect(countProposalItems(reply.card!)).toBe(1);
    expect(reply.card?.summaryAr).toContain(summary);
    expect(reply.text).toContain('توافق');
    expect(reply.text).not.toMatch(/تم(?:ت)? |ضفت|سجلت/u);
  });

  it('shows the exact return day of a trip', async () => {
    const { card } = await ask('فعل وضع السفر لحد يوم الحد', 'update_app_settings', { patch: { travelState: { active: true, returnDate: '2026-12-28' } } });
    expect(card?.settingsPatchProposal?.patch.travelState).toMatchObject({ active: true, returnDate: '2026-12-27' });
    expect(card?.summaryAr).toContain('الأحد 27 ديسمبر');
  });

  it('pauses habits from today until the day that was named', async () => {
    const { card } = await ask('وقف كل العادات لحد يوم الجمعة', 'update_app_settings', { patch: { habitPause: { kind: 'rest', startDate: '2026-12-25' } } });
    expect(card?.settingsPatchProposal?.patch.habitPause).toEqual({ kind: 'rest', startDate: TODAY, endDate: '2026-12-25' });
  });

  it('renames only on request, and shows both names', async () => {
    const { card } = await ask('غير اسم مهمة مراجعة العقد وسميها توقيع العقد', ...task({ operation: 'update', title: 'توقيع العقد', taskId: 't2' }));
    expect(card?.taskActions).toEqual([{ operation: 'update', title: 'توقيع العقد', taskId: 'task-doc' }]);
    expect(card?.summaryAr).toContain('«مراجعة العقد» ويبقى اسمه «توقيع العقد»');
  });

  it('drops a settings number nobody said', async () => {
    const { card } = await ask('ظبطلي النوم والمية', 'update_app_settings', { patch: { sleepTargetHours: 8, dailyWaterTargetLiters: 4 } });
    expect(card).toBeUndefined();
  });

  it('turns "off for half an hour" into a pause', async () => {
    const { card } = await ask('اقفل درع الشاشة نص ساعة', 'propose_shield_actions', { shieldActions: [{ operation: 'disable' }] });
    expect(card?.shieldActions).toEqual([{ operation: 'snooze', minutes: 30 }]);
  });

  it('says when no alert is ringing', async () => {
    expect(await ask('أجل المنبه 10 دقايق', 'propose_alarm_actions', { alarmActions: [{ operation: 'snooze_active' }] }))
      .toEqual({ text: 'مافيش تنبيه شغال دلوقتي عشان أتعامل معاه.', card: undefined });
  });
});
