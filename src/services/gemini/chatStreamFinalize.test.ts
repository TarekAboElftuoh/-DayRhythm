import { expect, it, vi } from 'vitest';
import { finalizeChatStreamResult } from './chatStreamFinalize';
import type { GeminiFunctionCall } from '../geminiSanitizer/callParser';

function finalize(fullText: string, calls: GeminiFunctionCall[] = [], usedReadTools = false) {
  const onDone = vi.fn();
  finalizeChatStreamResult({
    fullText, collectedFnCalls: calls, payload: { message: 'x' }, startedAt: Date.now(),
    memoriesAppliedCount: 0, activeModelUsed: 'm', usedReadTools, handlers: { onDelta: vi.fn(), onDone },
  });
  return onDone.mock.calls[0][0] as { text: string; noProposal: boolean };
}

it.each([
  'تم تجهيز إضافة الحدث في تقويمك فوراً بالمواصفات دي لتأكيدها:',
  'تمّ تجهيز المهمة، راجعها.',
  'جهزت لك العادة.',
  'تمت إضافة الحدث.',
  'أضفت المهمة.',
  'اضغط تأكيد للتطبيق.',
  '',
])('replaces a claim with no proposal and flags it for retry (%s)', (text) => {
  const done = finalize(text);
  expect(done.text).toContain('لم يتغيّر شيء');
  expect(done.noProposal).toBe(true);
});

it.each([
  'عندك حدثين النهارده بعد العصر.',
  'تحب أضيف حدث للمراجعة؟',
  'لم يتم تجهيز أي شيء، قولي الميعاد.',
  'الحدث اللي تمت إضافته امبارح لسه موجود.',
  'حضرتك عندك موعد بكرة.',
])('keeps an honest reply (%s)', (text) => {
  expect(finalize(text)).toMatchObject({ text, noProposal: false });
});

it('keeps an earlier add that was checked with a read tool', () => {
  expect(finalize('أيوه، تمت إضافة الحدث.', [], true).text).toBe('أيوه، تمت إضافة الحدث.');
});

it('keeps the claim when the proposal really arrived', () => {
  const text = 'تم تجهيز الحدث للتأكيد.';
  const done = finalize(text, [{
    name: 'propose_calendar_actions',
    args: { summaryAr: 'حدث', actions: [{ operation: 'create', title: '📅 مراجعة', startInMinutes: 20, durationMinutes: 15 }] },
  }]);
  expect(done.text).toBe(text);
});
