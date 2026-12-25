import { DAYRHYTHM_SYSTEM_INSTRUCTION } from './systemInstruction';
import { formatServerIsoTo12h, getActiveNowTime12, getActiveTodayIso } from './cacheAndTime';
import { zoneOfSnapshot } from '../../engines/prayerEngine';
import { DYNAMIC_HABIT_ANCHOR_LABELS } from '../../engines/lifeRhythmEngine';
import { formatSettingsSchemaForGemini } from '../../utils/settingsPatchValidator';
import { cleanDisplayMessageText } from '../geminiSanitizer/callParser';
import { promptContext } from './promptBlocks';
import { stripFenceTags, UNTRUSTED_DATA_RULE_AR } from '../../ai/untrustedText';
import type { ChatRequestPayload } from './config';

import { buildProtectedAndFreeWindowsBlock } from './chatPromptWindows';
import '../../ai/snapshotSlices';
import { getLiveSnapshotObject } from '../../ai/liveSnapshot';
import { retrieveRelevantMemories } from '../../ai/memoryStore';
import { ADVISOR_PROMPT_AR } from '../../ai/advisorPrompt';

const SETTINGS_HINT_RE = /(?:إعداد|اعداد|نوم|استيقاظ|صيام|مياه|ماء|هادئ|اجتماع|سفر|صمت|بطارية|شحن|تنبيه|كبسولة|ثيم|مظهر|شمس|لغة|صوت|اهتزاز|درع|شاشة|ويندوز|موقع|مدينة|عمل|شغل|تركيز|شعار|setting|sleep|fast|water|quiet|travel|theme|sound|focus|shield|battery|capsule|window|location|profile)/i;
const DAY_NAMES_AR = ['أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];
const STATIC_PREFIX = `${DAYRHYTHM_SYSTEM_INSTRUCTION}\n\n${ADVISOR_PROMPT_AR}\n\n${UNTRUSTED_DATA_RULE_AR}`;

export function buildChatSystemInstruction(
  payload: ChatRequestPayload,
  options?: { lean?: boolean }
): {
  systemInstruction: string;
  memoriesAppliedCount: number;
} {
  const lean = Boolean(options?.lean);
  const zone = zoneOfSnapshot(payload.settingsSnapshot);
  const todayIso = getActiveTodayIso(zone), now12 = getActiveNowTime12(zone);
  const userText = payload.message || '';

  const legacyMemories = Array.isArray(payload.memories)
    ? payload.memories.filter((m) => m && typeof m.ruleText === 'string' && m.ruleText.trim().length > 0)
    : [];
  const liveSnapshot = getLiveSnapshotObject(payload, { todayIso });
  const memoriesArr = retrieveRelevantMemories(
    userText,
    liveSnapshot,
    lean ? 6 : 10,
    legacyMemories as Array<{ id: string; ruleText: string; source: 'user' | 'gemini' | 'system_seed' }>
  );

  const memoriesBlock =
    memoriesArr.length > 0
      ? `\n\n=== الذاكرة ===\n${memoriesArr
          .map((m, idx) => `${idx + 1}. [${m.id.replace(/^legacy_/, '')}|${m.kind}] ${m.text.slice(0, 160)}`)
          .join('\n')}`
      : '';

  const nowMs = Date.now();
  const allUpcoming = (Array.isArray(payload.calendarEvents) ? payload.calendarEvents : [])
    .filter((e) => {
      const endMs = new Date(e.end || e.start).getTime();
      return Number.isNaN(endMs) || endMs >= nowMs;
    })
    .sort((a, b) => String(a.start).localeCompare(String(b.start)));
  const mentionedEvents = allUpcoming.filter((e) => {
    const s = (e.summary || '').trim();
    return s.length >= 2 && userText.includes(s);
  });
  const upcomingEvents = [...mentionedEvents, ...allUpcoming.filter((e) => !mentionedEvents.includes(e))]
    .slice(0, 10)
    .sort((a, b) => String(a.start).localeCompare(String(b.start)));
  const hiddenEvents = allUpcoming.length - upcomingEvents.length;
  const eventsListText =
    !lean && upcomingEvents.length > 0
      ? `\n\nالأحداث القادمة:\n<untrusted_calendar_events>\n${upcomingEvents
          .map(
            (e) =>
              `- [${e.id}${e.calendarId ? `|${e.calendarId}` : ''}] ${stripFenceTags(e.summary).slice(0, 48)} | ${String(e.start).slice(0, 10)} ${formatServerIsoTo12h(e.start)}${e.end ? `–${formatServerIsoTo12h(e.end)}` : ''}`
          )
          .join('\n')}\n</untrusted_calendar_events>${hiddenEvents > 0 ? `\n(+${hiddenEvents} أخرى؛ استخدم get_day)` : ''}`
      : '';

  const allTasks = Array.isArray(payload.tasks) ? payload.tasks : [];
  const sortedTasks = [...allTasks].sort((a, b) => Number(a.status === 'completed') - Number(b.status === 'completed'));
  const shownTasks = sortedTasks.slice(0, 8);
  const hiddenTasks = allTasks.length - shownTasks.length;
  const tasksListText =
    !lean && shownTasks.length > 0
      ? `\n\nالمهام:\n${shownTasks
          .map(
            (t) =>
              `- [${t.id}|${t.taskListId}] ${t.title.slice(0, 48)}${t.status === 'completed' ? ' ✓' : ''}${t.due ? ` (${t.due.slice(0, 10)})` : ''}`
          )
          .join('\n')}${hiddenTasks > 0 ? `\n(+${hiddenTasks} أخرى؛ استخدم get_day)` : ''}`
      : '';

  const medsListText =
    !lean && Array.isArray(payload.medications) && payload.medications.length > 0
      ? `\n\nالأدوية:\n${payload.medications
          .map((m) => {
            const doses = Array.isArray(m.times24) && m.times24.length > 0 ? m.times24.join(',') : m.time24 || 'غير محدد';
            const days = Array.isArray(m.daysOfWeek) && m.daysOfWeek.length > 0
              ? m.daysOfWeek.map((d) => DAY_NAMES_AR[d] ?? d).join('،')
              : 'يومياً';
            const policy = m.fastingPolicy && m.fastingPolicy !== 'auto-nearest' ? ` | صيام:${m.fastingPolicy}` : '';
            const course = m.courseEndDate ? ` | حتى:${m.courseEndDate}` : '';
            const refill = typeof m.remainingDoses === 'number' && m.remainingDoses >= 0
              ? ` | متبقي:${m.remainingDoses}${typeof m.totalDoses === 'number' && m.totalDoses > 0 ? `/${m.totalDoses}` : ''}`
              : '';
            const status = m.takenToday ? 'تم ✓' : m.takenDosesToday?.length ? `أُخذ(${m.takenDosesToday.join(',')})` : 'لم يؤخذ';
            return `- [${m.id}] ${m.name} | ${doses} | ${days}${policy}${course}${refill}${m.doseNote ? ` | ${m.doseNote}` : ''} | ${status}`;
          })
          .join('\n')}`
      : '';

  const allCreative = Array.isArray(payload.creativeActivities) ? payload.creativeActivities : [];
  const creativeListText =
    !lean && allCreative.length > 0
      ? `\n\nالهوايات:\n${allCreative
          .slice(0, 6)
          .map((a) => `- [${a.id}] ${a.name} (${a.sessionsInPeriod ?? a.sessionsThisWeek}/${a.goalCount ?? a.weeklyGoalSessions}) ${a.sessionMinutes}د${a.scheduledTime24 ? ` @${a.scheduledTime24}` : ''}${a.completedToday ? ' ✓' : ''}`)
          .join('\n')}${allCreative.length > 6 ? `\n(+${allCreative.length - 6}؛ استخدم get_day)` : ''}`
      : '';

  const habitsList = Array.isArray(payload.habits) ? payload.habits : [];
  const activeHabits = habitsList.filter((h) => h.status === 'active');
  const plannedHabits = habitsList.filter((h) => h.status === 'planned');
  const habitsBlockText =
    habitsList.length > 0
      ? `\n\n=== العادات ===${
          activeHabits.length > 0
            ? `\nنشطة:\n${activeHabits
                .map((h) => {
                  const anchorLabel = DYNAMIC_HABIT_ANCHOR_LABELS[h.anchor]?.labelAr ?? h.anchor;
                  const slot = h.skippedReasonAr
                    ? `${h.isFlexibleUnplaced ? 'غير موظفة' : 'متخطاة'}: ${h.skippedReasonAr}`
                    : h.resolvedTimeLabel
                      ? `${h.resolvedTimeLabel}${h.isFallbackSlot ? ' (بديل)' : ''}`
                      : h.isFlexibleUnplaced ? 'مرن' : 'غير محدد';
                  return `- [habitId=${h.id}] ${h.title} | ${anchorLabel} | ${h.durationMin} د | ${slot}${h.completedToday ? ' | تم ✓' : ''}`;
                })
                .join('\n')}`
            : ''
        }${
          plannedHabits.length > 0
            ? `\nمستقبلية (planned):\n${plannedHabits
                .map((h) => `- [habitId=${h.id}] ${h.title} | ${DYNAMIC_HABIT_ANCHOR_LABELS[h.anchor]?.labelAr ?? h.anchor} | ${h.durationMin} د | planned`)
                .join('\n')}`
            : ''
        }`
      : '';

  const longTermArchiveBlock =
    !lean && typeof payload.longTermChatContext === 'string' && payload.longTermChatContext.trim().length > 0
      ? `\n\n=== مقتطفات سابقة ===\n${payload.longTermChatContext.trim().slice(0, 500)}`
      : '';

  const settingsSchemaBlock =
    !lean && payload.settingsSnapshot?.lifeProfile && SETTINGS_HINT_RE.test(userText)
      ? `\n\n${formatSettingsSchemaForGemini(payload.settingsSnapshot.lifeProfile, payload.settingsSnapshot)}`
      : '';

  const seasonalAndFreeWindowsBlock = buildProtectedAndFreeWindowsBlock(payload, todayIso);
  const liveSnapshotBlock = `\n\n=== LIVE_STATE (JSON) ===\n${JSON.stringify(liveSnapshot)}`;
  const contextText = promptContext(payload, lean);
  const contextSection = contextText ? `\n\n=== السياق ===\n${contextText}` : '';

  // Static instructions first for Gemini implicit prefix caching; dynamic data follows.
  const systemInstruction = `${STATIC_PREFIX}\n\nالتاريخ: ${todayIso} | الوقت الآن: ${now12} | أجب باختصار مباشر؛ استخدم أدوات القراءة (get_day, get_settings) عند الحاجة لتفاصيل إضافية.${memoriesBlock}${longTermArchiveBlock}${contextSection}${seasonalAndFreeWindowsBlock}${habitsBlockText}${settingsSchemaBlock}${liveSnapshotBlock}${eventsListText}${tasksListText}${medsListText}${creativeListText}`;

  return { systemInstruction, memoriesAppliedCount: memoriesArr.length };
}

export function normalizeGeminiHistory(
  rawHistory?: Array<{ role: 'user' | 'model'; text: string }>
): Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> {
  if (!Array.isArray(rawHistory) || rawHistory.length === 0) return [];
  const merged: Array<{ role: 'user' | 'model'; text: string }> = [];
  for (const item of rawHistory) {
    if (!item || (item.role !== 'user' && item.role !== 'model')) continue;
    const text = typeof item.text === 'string' ? cleanDisplayMessageText(item.text).trim() : '';
    if (!text) continue;
    if (merged.length === 0 && item.role !== 'user') continue;
    const prev = merged[merged.length - 1];
    if (prev && prev.role === item.role) {
      prev.text = `${prev.text}\n\n${text}`.slice(0, 800);
    } else {
      merged.push({ role: item.role, text: text.slice(0, 800) });
    }
  }
  const recent = merged.slice(-8);
  while (recent.length > 0 && recent[0].role !== 'user') recent.shift();
  while (recent.length > 0 && recent[recent.length - 1].role === 'user') recent.pop();
  return recent.map((h) => ({ role: h.role, parts: [{ text: h.text }] }));
}

