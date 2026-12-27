import type { WidgetSnapshotV1 } from '../app/widgetSnapshotBuilder';
import { formatMinutes12h, getNowMinutesInTimeZone } from '../engines/prayerEngine';
import { isAuthError } from '../services/gemini/attemptPolicy';
import { fetchGeminiChatNonStream } from '../services/gemini/chatShared';
import { getGeminiApiKey, rememberWorkingModel, resolveGeminiModelOrder } from '../services/gemini/config';
import { GeminiBusyError, GeminiTimeoutError } from '../services/gemini/quotaState';
import { isSnapshotToday, liveNowCard, nextPrayerAt, upcomingItems } from './quickToday';

const ASK_TIMEOUT_MS = 10_000;
const MAX_MODELS = 2;
export const DEFAULT_TODAY_QUESTION = 'ما القادم في يومي الآن؟';

/** Builds a compact Arabic context brief from a WidgetSnapshotV1 without touching app stores. */
export function buildTodaySnapshotPrompt(question: string, snapshot: WidgetSnapshotV1 | null, nowMs = Date.now()): string {
  const lines: string[] = [
    'أنت المساعد السريع لتطبيق «إيقاع اليوم | DayRhythm». أجب بالعربية بوضوح وإيجاز (2–4 أسطر)، نصًا عاديًا دون Markdown، وبتوقيت 12 ساعة (ص/م).',
    'أنت هنا للقراءة فقط ولا تستطيع إضافة أو تعديل أو حذف أي شيء، فلا تقل إنك نفّذت شيئًا. لإضافة مهمة وجّه المستخدم إلى زر «إضافة مهمة»، ولأي تغيير آخر إلى محادثة Gemini داخل التطبيق.',
  ];

  if (!snapshot) {
    lines.push('لا توجد لقطة يومية متاحة حالياً؛ أجب باختصار قدر الإمكان.');
  } else {
    const today = isSnapshotToday(snapshot, nowMs);
    lines.push(`الوقت الآن: ${formatMinutes12h(getNowMinutesInTimeZone(snapshot.timeZone, new Date(nowMs)), 'ar')}`);
    if (today) lines.push(`التاريخ: ${snapshot.todayIso}`);
    else lines.push(`بيانات اليوم لم تُزامن بعد (آخر لقطة من ${snapshot.todayIso}). نبّه المستخدم إلى فتح التطبيق لتحديثها.`);

    const now = liveNowCard(snapshot, nowMs);
    if (now) lines.push(`${now.isNow ? 'الجاري الآن' : 'التالي'}: ${now.title}${now.time12h ? ` (${now.time12h})` : ''}`);
    const nextPrayer = nextPrayerAt(snapshot, nowMs);
    if (nextPrayer) lines.push(`الصلاة القادمة: ${nextPrayer.nameAr} (${nextPrayer.time12h})`);

    const upcoming = upcomingItems(snapshot, nowMs).slice(0, 6);
    if (upcoming.length > 0) {
      lines.push('الجدول القادم:');
      for (const item of upcoming) {
        lines.push(`- ${item.time12h}: ${item.title}${item.startEpochMs <= nowMs ? ' (جارٍ الآن)' : ''}`);
      }
    }

    const openTasks = today ? snapshot.tasks.filter((t) => !t.completed && t.isToday).slice(0, 6) : [];
    if (openTasks.length > 0) {
      lines.push('مهام اليوم المتبقية:');
      for (const t of openTasks) lines.push(`- ${t.title}${t.time12h ? ` (${t.time12h})` : ''}`);
    }

    // Paused and skipped habits are not due, so they are not "remaining".
    const openHabits = today
      ? snapshot.habits.filter((h) => !h.completed && h.state !== 'paused' && h.state !== 'skipped').slice(0, 5)
      : [];
    if (openHabits.length > 0) lines.push(`عادات متبقية: ${openHabits.map((h) => h.title).join('، ')}`);
  }

  lines.push(`سؤال المستخدم: ${question.trim() || DEFAULT_TODAY_QUESTION}`);
  return lines.join('\n');
}

export interface AskTodayResult {
  ok: boolean;
  answer: string;
  /** The key is missing or refused: only the app can fix it. */
  needsKey?: boolean;
}

function failure(error: unknown): AskTodayResult {
  if (isAuthError(error)) return { ok: false, needsKey: true, answer: 'مفتاح Gemini غير صالح أو مرفوض، غيّره من التطبيق' };
  if (error instanceof GeminiBusyError) return { ok: false, answer: error.message };
  if (error instanceof GeminiTimeoutError) return { ok: false, answer: 'تأخر رد Gemini، اسأل مرة أخرى' };
  if (error instanceof TypeError) return { ok: false, answer: 'تعذر الوصول إلى Gemini، تحقق من الإنترنت' };
  return { ok: false, answer: 'تعذر الحصول على رد، حاول لاحقًا' };
}

/** Queries Gemini over the app's own transport without writing to localStorage or mounting App. */
export async function askTodayFromSnapshot(
  question: string,
  snapshot: WidgetSnapshotV1 | null,
  signal?: AbortSignal,
): Promise<AskTodayResult> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return { ok: false, needsKey: true, answer: 'أضف مفتاح Gemini من التطبيق أولًا' };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, answer: 'لا يوجد اتصال بالإنترنت' };
  }

  const body = {
    contents: [{ role: 'user', parts: [{ text: buildTodaySnapshotPrompt(question, snapshot) }] }],
    // Thinking tokens count against this cap, so it is wider than four lines need.
    generationConfig: { temperature: 0.3, maxOutputTokens: 640 },
  };
  let lastError: unknown;
  for (const model of resolveGeminiModelOrder('fast').slice(0, MAX_MODELS)) {
    if (signal?.aborted) return { ok: false, answer: '' };
    try {
      const parts = await fetchGeminiChatNonStream({
        body, apiKey, model, route: 'fast', deadline: Date.now() + ASK_TIMEOUT_MS, signal,
      });
      const text = parts.filter((p) => !p.thought).map((p) => p.text ?? '').join('').trim();
      if (text) {
        rememberWorkingModel('fast', model);
        return { ok: true, answer: text };
      }
    } catch (error) {
      if (signal?.aborted) return { ok: false, answer: '' };
      lastError = error;
      if (isAuthError(error)) break;
    }
  }
  return failure(lastError);
}
