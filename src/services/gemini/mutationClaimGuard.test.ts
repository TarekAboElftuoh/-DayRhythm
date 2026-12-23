import { describe, expect, it, vi } from 'vitest';
import type { GeminiFunctionCall } from '../geminiSanitizer/callParser';
import { finalizeChatStreamResult } from './chatStreamFinalize';
import type { GeminiStreamDonePayload } from './config';
import { DOSE_NOT_LOGGED_AR } from './doseClaimGuard';
import { NOTHING_CHANGED_AR } from './mutationClaimGuard';

function finalize(fullText: string, opts: { message?: string; calls?: GeminiFunctionCall[]; usedReadTools?: boolean } = {}) {
  const onDone = vi.fn<(done: GeminiStreamDonePayload) => void>();
  finalizeChatStreamResult({
    fullText, collectedFnCalls: opts.calls ?? [], payload: { message: opts.message ?? 'x' }, startedAt: Date.now(),
    memoriesAppliedCount: 0, activeModelUsed: 'm', usedReadTools: opts.usedReadTools ?? false,
    handlers: { onDelta: vi.fn(), onDone },
  });
  return onDone.mock.calls[0][0];
}
const caught = { text: NOTHING_CHANGED_AR, noProposal: true };

describe('delete / move / edit claims with no proposal', () => {
  it.each([
    'حذفت الموعد ✅',
    'حذفتُ المهمة من قائمتك.',
    'تمام، مسحتلك التذكير.',
    'شلت المهمة دي خلاص ✅',
    'لغيت لك الاجتماع.',
    'نقلت اجتماع الفريق لبكرة الساعة 5 ✅',
    'أجّلت المهمة لبكرة.',
    'رحّلت مهامك لبكرة ✅',
    'عدلت ميعاد الدكتور.',
    'غيّرت موعد المذاكرة لـ 7 م',
    'تمام يا بطل. ونقلت فيتامين د لبعد المغرب!',
    'خلاص، نقلت الموعد لبكرة.',
    'أنا حذفت المهمة ✅',
    '✅ حذفت الموعد',
    'I deleted the event ✅',
    "Done, I've moved your team meeting to 5 PM.",
  ])('replaces "%s" whatever the user wrote, even after a read tool', (text) => {
    expect(finalize(text)).toMatchObject(caught);
    expect(finalize(text, { usedReadTools: true })).toMatchObject(caught);
  });

  it.each([
    ['احذف موعد الدكتور', 'تم حذف الموعد ✅'],
    ['احذف موعد الدكتور', 'تم الحذف بنجاح ✅'],
    ['احذف موعد الدكتور', 'موعد الدكتور اتحذف ✅'],
    ['احذف موعد الدكتور', 'اتلغى خلاص ✅'],
    ['امسحها', 'مسحتها ✅'],
    ['انقل الجيم لبكرة', 'نقلت الجيم لبكرة ✅'],
    ['انقل الجيم لبكرة', 'تم نقله لبكرة 5:30 م'],
    ['عدّل ميعاد المذاكرة', 'تم التعديل ✅'],
    ['delete my gym task', 'I deleted it.'],
  ])('uses the order "%s" to read "%s"', (message, text) => {
    expect(finalize(text, { message, usedReadTools: true })).toMatchObject(caught);
    expect(finalize(text, { message: 'صباح الخير', usedReadTools: true }).text).toBe(text);
  });

  it.each([
    'تحب أحذف الموعد؟',
    'حذفت الموعد ولا لسه؟',
    'لو نقلت الموعد لبعد العصر هيبقى أريح.',
    'المهمة اللي حذفتها امبارح مش موجودة.',
    'إنت نقلت الموعد لبكرة.',
    'واضح إنك غيرت الموعد من التقويم.',
    'لم يتم حذف الموعد.',
    'ما حذفتش أي مهمة.',
    'تقدر تعدل المهمة من صفحة المهام.',
    'حدثت مشكلة في الموعد.',
    'بعد ما نقلت الاجتماع بقى عندك وقت فاضي.',
    'ممكن أنقل الاجتماع لبكرة لو تحب.',
    'المهمة دي هتتنقل لبكرة لوحدها لو ما خلصتش.',
    'عندك اجتماع اتأجل من الأسبوع اللي فات.',
    'You can move the meeting from the calendar.',
    'The meeting was moved to 5 PM.',
  ])('keeps honest text "%s"', (text) => {
    expect(finalize(text)).toMatchObject({ text, noProposal: false });
  });

  it.each([
    'العيادة أجلت الموعد ليوم الخميس.',
    'الشركة غيرت ميعاد الاجتماع.',
    'سارة نقلت الاجتماع لبكرة.',
  ])('does not read "she / it moved" as "I moved": "%s"', (text) => {
    for (const usedReadTools of [false, true]) expect(finalize(text, { usedReadTools })).toMatchObject({ text, noProposal: false });
  });

  it('«غير» is an order only when it is the verb', () => {
    const text = 'الاجتماع اتأجل لبكرة.';
    for (const message of ['فيه ايه غير الاجتماع', 'رتب يومي من أجل الاجتماع']) expect(finalize(text, { message }).text).toBe(text);
    for (const message of ['غيّر ميعاد الاجتماع', 'لو سمحت غير الاجتماع لبكرة']) expect(finalize(text, { message })).toMatchObject(caught);
  });

  it('keeps a report about an earlier change', () => {
    for (const message of ['الموعد اتحذف؟', 'شكرا', 'هو الموعد راح فين']) {
      expect(finalize('أيوه، تم حذف الموعد.', { message, usedReadTools: true }).text).toBe('أيوه، تم حذف الموعد.');
    }
  });

  it.each([
    ['عدل الرسالة دي', 'عدلت الرسالة: الاجتماع بكرة الساعة 5.'],
    ['عدل رسالة تأجيل الاجتماع', 'عدلت رسالة الاجتماع:\nأهلاً، الاجتماع بكرة.'],
    ['عدلها وخليها رسمية', `عدلتها.\n${'نص الرسالة الجديد الرسمي. '.repeat(6)}`],
  ])('leaves text rewriting alone ("%s")', (message, text) => {
    expect(finalize(text, { message })).toMatchObject({ text: text.trim(), noProposal: false });
  });

  it('keeps the text when a proposal really arrived', () => {
    const done = finalize('حذفت الموعد، أكّد الكارت ✅', {
      message: 'احذف الموعد',
      calls: [{ name: 'propose_calendar_actions', args: { summaryAr: 'حذف', actions: [{ operation: 'delete', eventId: 'e1', title: '📅 مراجعة' }] } }],
    });
    expect(done.pendingProposal?.actions).toHaveLength(1);
    expect(done).toMatchObject({ text: 'حذفت الموعد، أكّد الكارت ✅', noProposal: false });
  });

  it('the dose warning wins when a reply makes both claims', () => {
    expect(finalize('سجلت جرعة الدواء وحذفت الموعد ✅').text).toBe(DOSE_NOT_LOGGED_AR);
  });
});
