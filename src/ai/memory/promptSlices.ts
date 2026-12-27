/**
 * Memory-owned LIVE_STATE slices. They sit outside the context-summary cut, so a busy day
 * can never push learned examples or the live settings out of the prompt.
 */
import { registerSnapshotSlice } from '../liveSnapshot';
import { getDismissedSuggestions } from './dismissedSuggestions';
import { getStyleExamples } from './styleStore';

const MAX_ARGS_CHARS = 420;

registerSnapshotSlice('liveSettings', ({ payload }) => {
  const profile = payload.settingsSnapshot?.lifeProfile;
  if (!profile) return undefined;
  return {
    weightKg: profile.weightKg,
    sleepTargetMinutes: profile.sleepTargetMinutes,
    dailyWaterTargetMl: profile.dailyWaterTargetMl,
    fastingDays: profile.fastingDays,
    rule: 'الإعدادات الحالية تغلب أي ذاكرة أو مثال متعارض معها',
  };
}, 0);

/**
 * Every example keeps its phrase; oversized arguments are omitted whole, never cut mid-JSON.
 * Yields to a dedicated `learnedContext` payload block so examples are never sent twice.
 */
registerSnapshotSlice('learnedExamples', ({ payload }) => {
  if ((payload as { learnedContext?: string }).learnedContext?.trim()) return undefined;
  return getStyleExamples().slice(0, 3).map(({ in: text, tool, args }) => (
    JSON.stringify(args).length <= MAX_ARGS_CHARS ? { text, tool, args } : { text, tool }
  ));
}, 0);

registerSnapshotSlice('refusedMemories', () => {
  const refused = getDismissedSuggestions().slice(0, 5);
  return refused.length ? { texts: refused, rule: 'لا تقترح حفظها مرة أخرى إلا إذا طلب بنفسه' } : undefined;
}, 1);
