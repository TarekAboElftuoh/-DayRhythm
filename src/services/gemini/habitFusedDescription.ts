import { buildFallbackFusedDescription, type SunAnchor } from '../../engines/rhythm/sunAnchors';
import { requestGeminiText } from './eventEmoji';

const SESSION_AR: Record<SunAnchor, string> = {
  'sun-morning': 'شمس الصباح بعد الشروق',
  'sun-noon': 'شمس الظهيرة (بعد صلاة الظهر وبحذر)',
  'sun-evening': 'شمس الغروب',
};

/**
 * One short Arabic line merging the habit with its sun session. Never throws: offline, no key,
 * timeout or a bad reply all resolve to the deterministic fallback.
 */
export async function generateHabitFusedDescription(
  title: string,
  anchor: SunAnchor,
  signal: AbortSignal = new AbortController().signal
): Promise<string> {
  const text = await requestGeminiText(
    `اكتب جملة عربية واحدة قصيرة (أقل من 140 حرفاً) تدمج العادة «${title}» مع ${SESSION_AR[anchor]} ` +
      'وفائدتها للمستخدم. بدون إيموجي وبدون أي مقدمات.',
    signal,
    { maxOutputTokens: 120, timeoutMs: 6000 }
  );
  const clean = (text ?? '').replace(/\s+/g, ' ').replace(/^["«»\s]+|["«»\s]+$/g, '').trim();
  return clean.length >= 8 ? clean.slice(0, 280) : buildFallbackFusedDescription(title, anchor);
}
