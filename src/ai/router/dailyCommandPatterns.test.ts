import { describe, expect, it, vi } from 'vitest';
import type { ScheduleBlock } from '../../types/dayrhythm';
import type { GeminiDayState } from '../localReadState';
import { routeProviderTurn } from '../providerRouter';
import { routeTierZero } from './aliasRouter';
import { replyToCommand } from './localReply';

vi.mock('../memoryStore', () => ({ retrieveRelevantMemories: vi.fn() }));

const ctx = { timeZone: 'Africa/Cairo', nowMs: Date.parse('2026-12-22T12:10:00Z') };
const dateIso = '2026-12-22';

function block(categoryAr: string, startMin: number, extra: Partial<ScheduleBlock> = {}): ScheduleBlock {
  return {
    id: categoryAr, categoryAr, startMin, durationMin: 30, minDurationMin: 5, emojiPair: '',
    isAnchor: false, travelGroup: 'A_FIXED', canShiftEvening: false, completed: false, deleted: false, ...extra,
  };
}

const day = {
  dateIso,
  blocks: [
    block('اتصال', 980), block('الكشف', 540), block('اجتماع', 840),
    block('الورق', 930, { completed: true }), block('مشوار ملغي', 945, { deleted: true }),
    block('مشوار بكرة', 960, { dateIso: '2026-12-23' }), block('تسليم', 0, { isAllDay: true }),
  ],
} satisfies Pick<GeminiDayState, 'dateIso' | 'blocks'> as GeminiDayState;

function reply(text: string, snapshot?: GeminiDayState) {
  const hit = routeTierZero(text, ctx);
  if (hit.kind === 'command') return replyToCommand(hit.command, snapshot, undefined);
  if (hit.kind === 'ask') return { text: hit.text };
}

describe('Tier-0 daily commands', () => {
  it.each([
    ['ضيف مهمة تجديد الاشتراك', 'تجديد الاشتراك'],
    ['اكتب مهمة مراجعة التقرير', 'مراجعة التقرير'],
    ['ekteb mohema Review Q4', 'Review Q4'],
    ['فكّرني بـ دفع الفاتورة', 'دفع الفاتورة'],
    ['فكرني بشراء عيش', 'شراء عيش'],
    ['فكرني بالفاتورة', 'الفاتورة'],
    ['fakkarny b-Pay the bill', 'Pay the bill'],
  ])('proposes one task for %s', (text, title) => {
    const args = { operation: 'create', title };
    expect(routeTierZero(text, ctx)).toEqual({ kind: 'command', command: { tool: 'propose_task_actions', args } });
    expect(reply(text)?.pendingProposal).toMatchObject({ status: 'pending', actions: [], taskActions: [args] });
  });

  it.each([
    ['اضبط منبه ٦ ونص الصبح', '06:30', '2026-12-23'],
    ['صحيني الساعة ٧ مساءً', '19:00', dateIso],
    ['sa7ini el sa3a 7 sob7', '07:00', '2026-12-23'],
    ['ezbat alarm 6 we nos el sob7', '06:30', '2026-12-23'],
    ['صحيني الساعة 07:00', '07:00', '2026-12-23'],
    ['صحيني الساعة 14:10', '14:10', '2026-12-23'],
    ['صحيني الساعة 14:15', '14:15', dateIso],
  ])('proposes the next timed-task alarm for %s', (text, scheduledTime, scheduledDate) => {
    const args = { operation: 'create', title: 'منبه', scheduledDate, scheduledTime };
    expect(routeTierZero(text, ctx)).toEqual({ kind: 'command', command: { tool: 'propose_task_actions', args } });
    expect(reply(text)?.pendingProposal).toMatchObject({ status: 'pending', actions: [], taskActions: [args] });
  });

  it.each(['صحيني الساعة 7', 'sa7ini elsa3a 7:30', 'اضبط منبه 6 ونص'])('asks for AM/PM for %s', (text) => {
    expect(routeTierZero(text, { ...ctx, waking: { start: 360, end: 700 } })).toMatchObject({ kind: 'ask' });
    expect(reply(text)?.pendingProposal).toBeUndefined();
  });

  it.each([
    ['ابدأ تركيز ٢٥ دقيقة', 25], ['جلسة تركيز نص ساعة', 30],
    ['ebda2 focus 50 de2ee2a', 50], ['galsa tarkeez nos sa3a', 30],
    ['ابدأ جلسة تركيز لمدة ساعتين', 120],
    ['ابدأ تركيز خمس دقايق', 5],
  ])('proposes one focus start for %s', (text, minutes) => {
    const focusActions = [{ operation: 'start', minutes }];
    expect(routeTierZero(text, ctx)).toEqual({ kind: 'command', command: { tool: 'propose_focus_actions', args: { focusActions } } });
    expect(reply(text)?.pendingProposal).toMatchObject({ status: 'pending', actions: [], focusActions });
  });

  it.each(['ايه اللي ورايا النهارده؟', 'eh elly waraya elnaharda', '3andy eh el-naharda?'])('shows the agenda for %s', (text) => {
    expect(reply(text, day)).toEqual({ text: '• طول اليوم · تسليم\n• \u206609:00\u2069 ص · الكشف\n• \u206602:00\u2069 م · اجتماع\n• \u206603:30\u2069 م · الورق\n• \u206604:20\u2069 م · اتصال' });
    expect(reply(text, { ...day, dateIso: '2026-12-23' })).toBeUndefined();
  });

  it.each(['باقي ايه النهارده؟', 'ba2i eh elnaharda?'])('shows current and upcoming open blocks for %s', (text) => {
    expect(reply(text, day)).toEqual({ text: '• طول اليوم · تسليم\n• \u206602:00\u2069 م · اجتماع\n• \u206604:20\u2069 م · اتصال' });
    expect(reply(text, { ...day, blocks: [] })).toEqual({ text: 'مافيش مواعيد باقية في جدول النهارده.' });
  });

  it('keeps the established today schedule route', () => {
    expect(routeTierZero('جدول اليوم', ctx)).toEqual({ kind: 'command', command: { tool: 'get_day', args: { dateIso } } });
  });

  it.each([
    'ضيف مهمة', 'ضيف مهمة جديدة', 'ضيف مهمة الساعة 9', 'اكتب مهمة ؟', 'اكتب مهمة 123',
    'ممكن تكتب مهمة دفع الفاتورة؟', 'ضيف مهمة مراجعة التقرير؟', 'ضيف مهمة ايه النهارده',
    'اكتب مهمة مراجعة التقرير وإمسح القديمة', 'اكتب مهمة مراجعة التقرير واظبط منبه 7 الصبح',
    'ضيف مهمة مراجعة التقرير وراجع الفاتورة', 'ضيف مهمة تنظيف\nاكتب مهمة فاتورة', 'ضيف مهمة بلاش قراءة',
    'ekteb mohema review mesh delwa2ty', 'ekteb mohema report and start focus',
    'فكرني بـ', 'فكرني بكره', 'فكرني بعد العصر', 'فكرني باللي قولته', 'فكرني بـ دفع الفاتورة بكرة', 'فكرني بـ دفع الفاتورة السبت',
    'فكرني بـ دفع الفاتورة؟', 'ماتكتبش مهمة الفاتورة', 'فكرني بـ دفع الفاتورة، واضبط منبه',
    'صحيني', 'صحيني الساعة', 'اضبط منبه الصبح', 'صحيني الساعة 7 الصبح؟', 'متصحينيش الساعة 7 الصبح',
    'ممكن تصحيني الساعة 7 الصبح', 'صحيني الساعة 7 الصبح وبعدها سجل كوباية', 'اضبط منبه 7 أو 8 الصبح',
    'صحيني الساعة 25:30', 'صحيني الساعة 6:90 الصبح', 'صحيني الساعة 7 الصبح بكرة', 'اضبط منبه 06:00 ونص الصبح',
    'msh sa7ini elsa3a 7 sob7', 'sa7ini elsa3a 7 sob7 w ebda2 focus 25 de2ee2a',
    'ابدأ تركيز', 'جلسة تركيز 25', 'ابدأ تركيز 0 دقيقة', 'ابدأ تركيز 181 دقيقة', 'ابدأ تركيز 2 دقيقة',
    'هل أبدأ تركيز 25 دقيقة', 'ابدأ تركيز 25 دقيقة؟', 'بلاش تبدأ تركيز 25 دقيقة',
    'ebda2 focus 25 de2ee2a ba3d el3asr', 'كنت بفكر أبدأ تركيز 25 دقيقة', 'جلسة تركيز نص ساعة وربع',
    'ايه اللي ورايا النهارده واشرحلي أعمله إزاي', 'باقي ايه النهارده في الشغل',
    'صباح الخير عامل ايه النهارده', '3andy eh elnaharda w bokra?',
  ])('falls through for %s', (text) => {
    expect(routeTierZero(text, ctx)).toEqual({ kind: 'miss' });
  });

  it('returns a focus card offline and sends a conversational miss to the Auto fallback', async () => {
    const cloud = vi.fn(async () => ({ text: 'cloud' }));
    const turn = { lane: 'chat', context: {}, signal: new AbortController().signal, cloud, allowLocalAnswer: false } as const;
    await expect(routeProviderTurn({ ...turn, mode: 'local', online: false, tierZero: () => reply('جلسة تركيز نص ساعة') }))
      .resolves.toMatchObject({ provider: 'tier0', value: { pendingProposal: { focusActions: [{ operation: 'start', minutes: 30 }] } } });
    expect(cloud).not.toHaveBeenCalled();
    await expect(routeProviderTurn({ ...turn, mode: 'auto', online: true, tierZero: () => reply('هل أبدأ تركيز 25 دقيقة؟') }))
      .resolves.toEqual({ provider: 'cloud', value: { text: 'cloud' } });
  });
});
