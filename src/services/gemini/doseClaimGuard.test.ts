import { describe, expect, it, vi } from 'vitest';
import type { GeminiFunctionCall } from '../geminiSanitizer/callParser';
import { finalizeChatStreamResult } from './chatStreamFinalize';
import type { ChatRequestPayload, GeminiStreamDonePayload } from './config';
import { DOSE_NOT_LOGGED_AR } from './doseClaimGuard';

function finalize(
  fullText: string,
  opts: { message?: string; calls?: GeminiFunctionCall[]; usedReadTools?: boolean } = {},
) {
  const onDone = vi.fn<(done: GeminiStreamDonePayload) => void>();
  const payload: ChatRequestPayload = {
    message: opts.message ?? 'x', medications: [{ id: 'm1', name: 'بنادول', times24: ['08:00'] }],
  };
  finalizeChatStreamResult({
    fullText, collectedFnCalls: opts.calls ?? [], payload, startedAt: Date.now(), memoriesAppliedCount: 0,
    activeModelUsed: 'm', usedReadTools: opts.usedReadTools ?? false, handlers: { onDelta: vi.fn(), onDone },
  });
  return onDone.mock.calls[0][0];
}

const markTaken: GeminiFunctionCall = {
  name: 'propose_medication_actions',
  args: { summaryAr: 'تسجيل جرعة', medicationActions: [{ operation: 'mark_taken', name: 'بنادول', medicationId: 'm1' }] },
};
const calendarOnly: GeminiFunctionCall = {
  name: 'propose_calendar_actions',
  args: { summaryAr: 'حدث', actions: [{ operation: 'create', title: '📅 مراجعة', startInMinutes: 20, durationMinutes: 15 }] },
};

describe('dose-logged claims with no medication action', () => {
  it.each([
    'سجلت جرعة البنادول ✅',
    'سجّلتُ جرعة الدواء ✅',
    'تمام، سجلتلك الجرعة.',
    'سجلت البنادول ✅',
    'الجرعة اتسجلت ✅',
    'تم تسجيل جرعة بنادول الساعة 8',
    'تمّ تأكيد جرعة المساء ✅',
    'تمام يا بطل. وسجلت قرص الحديد. اشرب ميه!',
    'علّمت على جرعة 8 ص إنها اتاخدت ✅',
    'حطيت علامة إن القرص اتاخد ✅',
    'علّمت البنادول كمأخوذ ✅',
    'I logged your dose ✅',
    "Done, I've recorded your medication.",
    'Your evening dose has been logged.',
  ])('replaces "%s"', (text) => {
    expect(finalize(text)).toMatchObject({ text: DOSE_NOT_LOGGED_AR, noProposal: true });
  });

  it.each(['سجلتها ✅', 'سجلتهالك ✅', 'تم التسجيل ✅', 'تم تسجيلها ✅', 'تم تأكيدها ✅', 'اتسجل ✅', 'اتسجلت خلاص', 'تم تسجيلها بنجاح ✅', 'تم ✅'])('uses the question when the reply names no dose: "%s"', (text) => {
    expect(finalize(text, { message: 'أخدت البنادول' }).text).toBe(DOSE_NOT_LOGGED_AR);
    expect(finalize(text, { message: 'صباح الخير' }).text).toBe(text);
  });

  it.each([
    'تحب أسجل جرعة البنادول؟',
    'سجلت جرعة الصبح ولا لسه؟',
    'هل سجلت الجرعة',
    'لم يتم تسجيل جرعة المساء.',
    'ما سجلتش الجرعة، أكدلي الميعاد.',
    'لو سجلت الجرعة من صفحة الأدوية هتظهر هنا.',
    'إنت سجلت جرعة البنادول الساعة 8.',
    'جرعة البنادول متسجلة من الساعة 8.',
    'تم تسجيل 5 أكواب. باقي جرعة فيتامين د بالليل.',
    'بكرة عندك دوام من 9.',
    'علمت إنك تعبان، خد الدواء مع الأكل.',
    'Your 8:00 dose is already logged.',
    'No dose logged yet today.',
    'The dose can be logged from the medication page.',
  ])('keeps honest text "%s"', (text) => {
    expect(finalize(text)).toMatchObject({ text, noProposal: false });
  });

  it('does not mistake other logged things for the dose the user mentioned', () => {
    const message = 'أخدت البنادول وشربت مية';
    for (const text of ['تم تسجيل 5 أكواب.', 'تمام ✅', 'سلامتك، عندك موعد بكرة.']) {
      expect(finalize(text, { message }).text).toBe(text);
    }
  });

  it('keeps a reminder message that came with its calendar card', () => {
    const text = 'سجلت تنبيه الدواء الساعة 9، أكّد الكارت.';
    expect(finalize(text, { message: 'فكرني آخد الدوا 9', calls: [calendarOnly] }).text).toBe(text);
    expect(finalize(text, { message: 'فكرني آخد الدوا 9' }).noProposal).toBe(true);
  });

  it('after a read tool, allows a report but never "I logged it"', () => {
    expect(finalize('تم تسجيل جرعة بنادول الساعة 8.', { usedReadTools: true }).text).toContain('تم تسجيل');
    expect(finalize('سجلت جرعة البنادول ✅', { usedReadTools: true }).text).toBe(DOSE_NOT_LOGGED_AR);
  });

  it('keeps the text when the medication card really arrived', () => {
    const done = finalize('سجلت جرعة البنادول، أكّد الكارت ✅', { calls: [markTaken] });
    expect(done.pendingProposal?.medicationActions).toHaveLength(1);
    expect(done).toMatchObject({ text: 'سجلت جرعة البنادول، أكّد الكارت ✅', noProposal: false });
  });

  it('an unrelated card does not excuse the claim, and stays confirmable', () => {
    const done = finalize('سجلت جرعة البنادول ✅ وجهزت الحدث', { calls: [calendarOnly] });
    expect(done.pendingProposal?.actions).toHaveLength(1);
    expect(done).toMatchObject({ text: DOSE_NOT_LOGGED_AR, noProposal: false });
  });
});
