import { Content } from '@google/genai';
import { sanitizeGeminiOutputText } from '../../src/services/geminiSanitizer';
import {
  getTodayIso,
  getNowTime12,
  payloadTimeZone,
  formatServerIsoTo12h,
  DAYRHYTHM_SYSTEM_INSTRUCTION,
  proposeCalendarActionsDeclaration,
  proposeTaskActionsDeclaration,
  proposeMedicationActionsDeclaration,
  proposeCreativeActionsDeclaration,
  proposeProfileUpdatesDeclaration,
  proposeMemoryActionsDeclaration,
} from '../config';
import {
  ChatRequestPayload,
  GeminiTtlLruCache,
  hashCacheKey,
  normalizeQueryForCache,
} from './geminiShared';

export function normalizeGeminiHistory(
  rawHistory?: Array<{ role: 'user' | 'model'; text: string }>
): Content[] {
  if (!Array.isArray(rawHistory) || rawHistory.length === 0) return [];
  const merged: Array<{ role: 'user' | 'model'; text: string }> = [];
  for (const item of rawHistory) {
    if (!item || (item.role !== 'user' && item.role !== 'model')) continue;
    const text = typeof item.text === 'string' ? sanitizeGeminiOutputText(item.text).cleanText.trim() : '';
    if (!text) continue;
    if (merged.length === 0 && item.role !== 'user') {
      continue;
    }
    const prev = merged[merged.length - 1];
    if (prev && prev.role === item.role) {
      prev.text = `${prev.text}\n\n${text}`.slice(0, 1200);
    } else {
      merged.push({ role: item.role, text: text.slice(0, 1200) });
    }
  }
  const recent = merged.slice(-10);
  while (recent.length > 0 && recent[0].role !== 'user') {
    recent.shift();
  }
  while (recent.length > 0 && recent[recent.length - 1].role === 'user') {
    recent.pop();
  }
  return recent.map((h) => ({
    role: h.role,
    parts: [{ text: h.text }],
  }));
}

export function buildChatSystemInstruction(
  payload: ChatRequestPayload,
  options?: { lean?: boolean }
): {
  systemInstruction: string;
  memoriesAppliedCount: number;
} {
  // Plain conversation skips the calendar/tasks/meds dumps and the old archive:
  // they were pure prefill latency on every "ازيك".
  const lean = Boolean(options?.lean);
  const timeZone = payloadTimeZone(payload);
  const todayIso = getTodayIso(timeZone);
  const now12 = getNowTime12(timeZone);
  const dayNamesAr = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

  const memoriesArr = Array.isArray(payload.memories)
    ? payload.memories.filter((m) => m && typeof m.ruleText === 'string' && m.ruleText.trim().length > 0)
    : [];

  const memoriesBlock =
    memoriesArr.length > 0
      ? `\n\n=== ذاكرة المستخدم الدائمة ===\n${memoriesArr
          .slice(0, 20)
          .map(
            (m, idx) =>
              `${idx + 1}. [id=${m.id}|${m.category}] ${m.ruleText.trim().slice(0, 180)}`
          )
          .join('\n')}`
      : '';

  const eventsListText =
    !lean && Array.isArray(payload.calendarEvents) && payload.calendarEvents.length > 0
      ? `\n\nأحداث Google Calendar:\n${payload.calendarEvents
          .slice(0, 18)
          .map((e) => `- [id=${e.id}${e.calendarId ? `|cal=${e.calendarId}` : ''}] ${e.summary} | ${formatServerIsoTo12h(e.start, timeZone)}${e.end ? `–${formatServerIsoTo12h(e.end, timeZone)}` : ''}`)
          .join('\n')}`
      : '';

  const tasksListText =
    !lean && Array.isArray(payload.tasks) && payload.tasks.length > 0
      ? `\n\nمهام Google Tasks:\n${payload.tasks
          .slice(0, 15)
          .map(
            (t) =>
              `- [taskId=${t.id}|list=${t.taskListId}] ${t.title} | ${t.status === 'completed' ? 'مكتملة' : 'قيد التنفيذ'}${t.due ? ` | ${t.due.slice(0, 10)}` : ''}`
          )
          .join('\n')}`
      : '';

  const medsListText =
    !lean && Array.isArray(payload.medications) && payload.medications.length > 0
      ? `\n\nقائمة العلاجات والمكملات الحالية:\n${payload.medications
          .map((m) => {
            const doses =
              Array.isArray(m.times24) && m.times24.length > 0
                ? m.times24.join(', ')
                : m.time24 || 'بدون ميعاد محدد بعد';
            const daysStr =
              Array.isArray(m.daysOfWeek) && m.daysOfWeek.length > 0
                ? `أيام: ${m.daysOfWeek.map((d) => dayNamesAr[d] ?? d).join('، ')}`
                : 'يومياً';
            const courseStr = m.courseEndDate ? ` | ينتهي الكورس: ${m.courseEndDate}` : '';
            const refillStr =
              typeof m.remainingDoses === 'number' && m.remainingDoses >= 0
                ? ` | المتبقي: ${m.remainingDoses}${typeof m.totalDoses === 'number' && m.totalDoses > 0 ? `/${m.totalDoses}` : ''} جرعة (تنبيه قبل ${m.refillAlertDays ?? 3} أيام)`
                : '';
            return `- [medicationId=${m.id}] ${m.name} | المواعيد: ${doses} | التكرار: ${daysStr}${courseStr}${refillStr}${m.doseNote ? ` | ${m.doseNote}` : ''} | حالة اليوم: ${m.takenToday ? 'تم التناول ✓' : m.takenDosesToday && m.takenDosesToday.length > 0 ? `أُخذ (${m.takenDosesToday.join(', ')})` : 'لم يُؤخذ بعد'}`;
          })
          .join('\n')}`
      : '';

  const creativeListText =
    !lean && Array.isArray(payload.creativeActivities) && payload.creativeActivities.length > 0
      ? `\n\nالأنشطة الإبداعية والهوايات المسجلة:\n${payload.creativeActivities
          .map((a) => {
            const cadAr =
              a.cadence === 'daily' ? 'يومي' : a.cadence === 'monthly' ? 'شهري' : 'أسبوعي';
            return `- [activityId=${a.id}] ${a.emoji ?? '🎨'} ${a.name} | (${cadAr}: ${a.sessionsInPeriod ?? a.sessionsThisWeek}/${a.goalCount ?? a.weeklyGoalSessions}) | المدة: ${a.sessionMinutes} د${a.expiresOnDate ? ` | حتى ${a.expiresOnDate}` : ''}${a.scheduledTime24 ? ` | موعد مجدول: ${a.scheduledTime24}` : ''} | اليوم: ${a.completedToday ? 'أُنجز ✓' : 'لم يُنجز بعد'}`;
          })
          .join('\n')}`
      : '';

  const longTermArchiveBlock =
    !lean &&
    typeof payload.longTermChatContext === 'string' &&
    payload.longTermChatContext.trim().length > 0
      ? `\n\n=== مقتطفات مرجعية سابقة ===\n${payload.longTermChatContext.trim().slice(0, 1400)}`
      : '';

  const contextText = (payload.contextSummary ?? '').slice(0, lean ? 600 : 1800);
  const systemInstruction = `${DAYRHYTHM_SYSTEM_INSTRUCTION}\n\nالتاريخ: ${todayIso} | الوقت الآن: ${now12} | التزم حرفياً بالدستور والذاكرة أدناه وأجب باختصار مباشر وسريع.${memoriesBlock}${longTermArchiveBlock}\n\n=== الدستور والسياق ===\n${contextText}${eventsListText}${tasksListText}${medsListText}${creativeListText}`;

  return { systemInstruction, memoriesAppliedCount: memoriesArr.length };
}

// Tools cost a tool round-trip plus their declarations on every turn. Attach them only
// when the message may change data; a greeting must not pay for six function schemas.
const ACTION_INTENT_PATTERN =
  /(أضف|اضف|ضيف|ضيّف|أنشئ|انشئ|اعمل|أنشأ|جدول|جدوللي|عدّل|عدل|غيّر|غير|احذف|امسح|ألغ|الغ|ذكرني|فكّرني|فكرني|مهمة|مهمه|مهام|تاسك|موعد|حدث|أحداث|دواء|علاج|جرعة|نشاط|عادة|هدف|ذاكرة|قاعدة|احفظ|سجل|سجّل|أجل|انقل|رحّل|رتب|نظم|plan|schedule|remind|create|add|edit|delete|cancel|task|event|memory)/i;

export function shouldAttachChatTools(message?: string): boolean {
  return ACTION_INTENT_PATTERN.test(message ?? '');
}

// Dedicated function-calling tools for Chat (NO forced googleSearch grounding on every chat turn,
// which previously exhausted Google Search quota and caused 429 RESOURCE_EXHAUSTED on normal messages!)
export const GEMINI_CHAT_TOOLS = [
  {
    functionDeclarations: [
      proposeCalendarActionsDeclaration,
      proposeTaskActionsDeclaration,
      proposeMedicationActionsDeclaration,
      proposeCreativeActionsDeclaration,
      proposeProfileUpdatesDeclaration,
      proposeMemoryActionsDeclaration,
    ],
  },
];

// Fastest stable model first (measured ~0.8s to first token), then the stronger fallbacks.
export const GEMINI_CHAT_MODEL_CHAIN = [
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash',
  'gemini-4-hydrogen',
] as const;

export interface CachedChatValue {
  text: string;
  memoriesAppliedCount: number;
  model: string;
}

export const chatResponseCache = new GeminiTtlLruCache<CachedChatValue>(150, 10 * 60_000);

function isContextDependentQuery(raw: string): boolean {
  const q = normalizeQueryForCache(raw);
  if (q.length <= 12) return true;
  return /(^|\s)(ده|دي|دول|كمل|كمّل|أكمل|اكمل|وضح|وضّح|اشرح|لماذا|ليه|غيره|غيّره|عدله|عدّله|احذفه|تمام|نعم|لا|أوك|اوك|ok|yes|no|more|continue|it|that|this|above)(\s|$)/i.test(
    q
  );
}

export function buildChatCacheKey(payload: ChatRequestPayload, formattedHistory: Content[], uid: string): string {
  // 10-minute time bucket so repeated Q&A hits cache rapidly while time-relative answers stay fresh
  const timeBucket10m = Math.floor(Date.now() / (10 * 60_000));
  const memoriesSig = (payload.memories ?? []).map((m) => `${m.id}:${m.category}:${m.ruleText}`);
  const eventsSig = (payload.calendarEvents ?? [])
    .slice(0, 28)
    .map((e) => `${e.id}:${e.summary}:${e.start}:${e.end ?? ''}`);
  const tasksSig = (payload.tasks ?? [])
    .slice(0, 20)
    .map((t) => `${t.id}:${t.title}:${t.status}:${t.due ?? ''}`);
  const medsSig = (payload.medications ?? []).map(
    (m) => `${m.id}:${m.name}:${m.takenToday ? 1 : 0}:${m.remainingDoses ?? -1}`
  );
  const includeHistory = isContextDependentQuery(payload.message ?? '');
  const historySig = includeHistory
    ? formattedHistory.slice(-4).map((h) => ({
        role: h.role,
        text: (h.parts?.[0]?.text ?? '').slice(0, 220),
      }))
    : [];
  return hashCacheKey([
    'chat_v2',
    uid, // one account never gets another's answer
    getTodayIso(payloadTimeZone(payload)),
    payloadTimeZone(payload),
    timeBucket10m,
    normalizeQueryForCache(payload.message ?? ''),
    historySig,
    (payload.contextSummary ?? '').slice(0, 900),
    memoriesSig,
    eventsSig,
    tasksSig,
    medsSig,
  ]);
}
