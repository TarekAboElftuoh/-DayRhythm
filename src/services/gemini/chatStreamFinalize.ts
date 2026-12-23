import type { ChatRequestPayload, ChatStreamHandlers } from './config';
import { recordLastChatUsage, type GeminiUsageMetadata } from './chatShared';
import { extractPendingProposalFromFunctionCalls } from '../geminiSanitizer/proposalExtractor';
import { sanitizeGeminiOutputText, type GeminiFunctionCall } from '../geminiSanitizer/callParser';
import { validateGeminiScheduleProposal } from '../geminiSanitizer/validateScheduleProposal';

// JS `\b` is ASCII-only, so Arabic word edges use letter lookarounds.
const ITEM = '(?:ال)?(?:حدث|أحداث|احداث|موعد|مواعيد|مهمة|مهمه|مهام|عادة|عاده|تنبيه|تذكير)';
const DONE_CLAIM_RE = new RegExp(
  `(?<!\\p{L})[وف]?(?:تم(?:ت)?\\s+(?:إضافة|اضافة|جدولة|إنشاء)|أضفت|اضفت|جدولت)(?!\\p{L})[\\s\\S]{0,80}?${ITEM}|\\b(?:added|scheduled|created)\\b[\\s\\S]{0,80}\\b(?:events?|tasks?|habits?|reminders?)\\b`,
  'iu',
);
const READY_CLAIM_RE = new RegExp(
  `(?<!\\p{L})[وف]?(?:تم(?:ت)?\\s+(?:تجهيز|إعداد|تحضير)|جهزت(?:لك)?|حضرت\\s?لك|أعددت)(?!\\p{L})[\\s\\S]{0,100}?(?:تأكيد|للتأكيد|تقويمك|الكارت|(?<!\\p{L})(?:ال)?(?:إضافة|اضافة|تعديل|حذف|اقتراح)|${ITEM})|اضغط(?:ي)?\\s+(?:على\\s+)?[«"]?تأكيد`,
  'u',
);
const NO_PROPOSAL_AR = '⚠️ لم يصل أي اقتراح للتأكيد، فلم يتغيّر شيء — أعد إرسال الطلب.';
const BAD_PROPOSAL_AR = '⚠️ تعذّر تجهيز اقتراح صالح من الرد، فلم يتغيّر شيء — أعد صياغة الطلب.';

export function finalizeChatStreamResult(params: {
  fullText: string;
  collectedFnCalls: GeminiFunctionCall[];
  payload: ChatRequestPayload;
  startedAt: number;
  memoriesAppliedCount: number;
  activeModelUsed: string;
  usedReadTools: boolean;
  usageMetadata?: GeminiUsageMetadata;
  handlers: ChatStreamHandlers;
}): void {
  const { fullText, collectedFnCalls, payload, startedAt, memoriesAppliedCount, activeModelUsed, handlers } = params;
  recordLastChatUsage(params.usageMetadata);
  const sanitized = sanitizeGeminiOutputText(fullText, collectedFnCalls);
  const rawProposal = extractPendingProposalFromFunctionCalls(sanitized.recoveredFnCalls, {
    settingsSnapshot: payload.settingsSnapshot,
    skipScheduleGuard: true,
  });

  let pendingProposal = rawProposal;
  let guardRefusalNote: string | null = null;

  if (rawProposal && payload.settingsSnapshot?.lifeProfile) {
    const guardResult = validateGeminiScheduleProposal(rawProposal, {
      lifeProfile: payload.settingsSnapshot.lifeProfile,
      freeWindows: payload.freeWindows ?? payload.settingsSnapshot.freeWindows,
      calendarEvents: payload.calendarEvents,
      travelState: payload.settingsSnapshot.travelState,
    });
    pendingProposal = guardResult.filteredProposal;
    if (!guardResult.allowed && guardResult.refusalMessageAr) {
      guardRefusalNote = guardResult.refusalMessageAr;
    }
  }

  const bare = sanitized.cleanText.replace(/[\u064B-\u065F\u0670]/g, '');
  // A reply that used read tools may truthfully report something added earlier.
  const ghostClaim =
    !pendingProposal &&
    !guardRefusalNote &&
    (!bare || READY_CLAIM_RE.test(bare) || (!params.usedReadTools && DONE_CLAIM_RE.test(bare)));
  const emptyReply = sanitized.recoveredFnCalls.length ? BAD_PROPOSAL_AR : NO_PROPOSAL_AR;

  const finalText =
    guardRefusalNote && !pendingProposal
      ? guardRefusalNote
      : guardRefusalNote
        ? `${sanitized.cleanText ? `${sanitized.cleanText}\n\n` : ''}${guardRefusalNote}`
        : ghostClaim
          ? emptyReply
          : sanitized.cleanText ||
            (pendingProposal
              ? pendingProposal.summaryAr || 'أعددتُ التعديلات المطلوبة — راجع التفاصيل وأكد التنفيذ.'
              : emptyReply);

  handlers.onDone({
    text: finalText,
    pendingProposal,
    latencyMs: Math.max(1, Date.now() - startedAt),
    memoriesAppliedCount,
    model: activeModelUsed,
    cached: false,
    // The caller only uses this to skip caching; a ghost warning must not be replayed from cache.
    usedReadTools: params.usedReadTools || ghostClaim,
  });
}
