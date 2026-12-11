import type { WidgetSnapshotV1 } from '../app/widgetSnapshotBuilder';
import { getGeminiApiKey, resolveGeminiModelOrder, withModelConfig } from '../services/gemini/config';

const ASK_TIMEOUT_MS = 10_000;
const MAX_MODELS = 2;

/** Builds a compact Arabic context brief from a WidgetSnapshotV1 without touching app stores. */
export function buildTodaySnapshotPrompt(question: string, snapshot: WidgetSnapshotV1 | null): string {
  const lines: string[] = [
    'أنت المساعد السريع لتطبيق «إيقاع اليوم | DayRhythm». أجب بالعربية بوضوح وإيجاز (٢–٤ أسطر) وبتوقيت ١٢ ساعة (ص/م).',
  ];

  if (!snapshot) {
    lines.push('لا توجد لقطة يومية متاحة حالياً؛ أجب باختصار قدر الإمكان.');
  } else {
    lines.push(`التاريخ: ${snapshot.todayIso}`);
    if (snapshot.nowCard) {
      lines.push(`الآن/التالي: ${snapshot.nowCard.title} (${snapshot.nowCard.time12h || snapshot.nowCard.subtitle})`);
    }
    const nextPrayer = snapshot.prayers.find((p) => p.isNext);
    if (nextPrayer) lines.push(`الصلاة القادمة: ${nextPrayer.nameAr} (${nextPrayer.time12h})`);

    const upcoming = snapshot.timeline.slice(0, 6);
    if (upcoming.length > 0) {
      lines.push('الجدول القادم:');
      for (const item of upcoming) {
        lines.push(`- ${item.time12h}: ${item.title}${item.completed ? ' (مكتمل)' : ''}`);
      }
    }

    const openTasks = snapshot.tasks.filter((t) => !t.completed && t.isToday).slice(0, 6);
    if (openTasks.length > 0) {
      lines.push('مهام اليوم المتبقية:');
      for (const t of openTasks) {
        lines.push(`- ${t.title}${t.time12h ? ` (${t.time12h})` : ''}`);
      }
    }

    const openHabits = snapshot.habits.filter((h) => !h.completed).slice(0, 5);
    if (openHabits.length > 0) {
      lines.push(`عادات متبقية: ${openHabits.map((h) => h.title).join('، ')}`);
    }
  }

  lines.push(`سؤال المستخدم: ${question.trim() || 'ما القادم في يومي الآن؟'}`);
  return lines.join('\n');
}

export interface AskTodayResult {
  ok: boolean;
  answer: string;
}

/** Queries Gemini using existing config helpers without writing to localStorage or mounting App. */
export async function askTodayFromSnapshot(
  question: string,
  snapshot: WidgetSnapshotV1 | null,
  signal?: AbortSignal,
): Promise<AskTodayResult> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return { ok: false, answer: 'لم يتم إعداد مفتاح Gemini في التطبيق الرئيسي بعد.' };
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ok: false, answer: 'لا يوجد اتصال بالإنترنت حالياً.' };
  }

  const prompt = buildTodaySnapshotPrompt(question, snapshot);
  const models = resolveGeminiModelOrder('fast').slice(0, MAX_MODELS);

  for (const model of models) {
    if (signal?.aborted) return { ok: false, answer: '' };
    const ctrl = new AbortController();
    const onAbort = () => ctrl.abort();
    signal?.addEventListener('abort', onAbort);
    const timer = setTimeout(() => ctrl.abort(), ASK_TIMEOUT_MS);

    try {
      const body = withModelConfig(
        {
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.3, maxOutputTokens: 280 },
        },
        model,
        'fast',
        true,
      );
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: ctrl.signal,
        },
      );
      if (!res.ok) continue;
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('').trim();
      if (text) return { ok: true, answer: text };
    } catch {
      if (signal?.aborted) return { ok: false, answer: '' };
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
  }

  return { ok: false, answer: 'تعذر الحصول على رد الآن. حاول مرة أخرى.' };
}
