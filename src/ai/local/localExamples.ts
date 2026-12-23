/**
 * Few-shot examples in the exact shape the grammar allows (never copied from the holdout). A day in the
 * request must show up as a date in the arguments, so dates are computed from the current day.
 */
import { addDaysIso } from '../../engines/hydration/hydrationDays';
import type { LocalExample } from './localPrompt';

const write = (text: string, tool: string, listKey: string, item: Record<string, unknown>): LocalExample =>
  ({ text, tool, args: { [listKey]: [item] } });

export function localExamples(today: string): LocalExample[] {
  const tomorrow = addDaysIso(today, 1);
  return [
    write('ضيف مهمة أكلم السباك بكرة الساعة ٦ المغرب في قائمة البيت', 'propose_task_actions', 'taskActions',
      { operation: 'create', title: 'أكلم السباك', scheduledDate: tomorrow, scheduledTime: '18:00', taskListId: 'البيت' }),
    write('سجل ميعاد مع المحاسب بكرا الساعة ٣ العصر', 'propose_calendar_actions', 'actions',
      { operation: 'create', title: 'ميعاد مع المحاسب', dateIso: tomorrow, startTime24: '15:00' }),
    write('ضيف دوا ضغط الساعة ٨ الصبح', 'propose_medication_actions', 'medicationActions',
      { operation: 'add', name: 'دوا ضغط', time24: '08:00' }),
    write('اتمرنت جيتار ٢٠ دقيقة', 'propose_creative_actions', 'creativeActions',
      { operation: 'log_session', name: 'جيتار', sessionMinutes: 20 }),
    write('ضيف عادة تمارين الصبح', 'propose_habit_actions', 'habitActions', { operation: 'add', title: 'تمارين', anchor: 'after-wake' }),
    write('شربت ٢ كوباية', 'propose_hydration_actions', 'hydrationActions', { operation: 'add_cups', cups: 2 }),
    write('ابدأ تركيز ٢٥ دقيقة', 'propose_focus_actions', 'focusActions', { operation: 'start', minutes: 25 }),
    write('أجل المنبه ٥ دقايق', 'propose_alarm_actions', 'alarmActions', { operation: 'snooze_active', minutes: 5 }),
    write('اقفل درع الشاشة', 'propose_shield_actions', 'shieldActions', { operation: 'disable' }),
    write('روقت الأوضة النهارده', 'propose_ritual_actions', 'ritualActions', { operation: 'mark_done', ritualId: 'room_weekly' }),
    write('افتكر إني بحب أمشي بالليل', 'propose_memory_actions', 'memoryActions',
      { operation: 'add', category: 'general', ruleText: 'بحب أمشي بالليل' }),
    { text: 'وزني بقى ٨١ كيلو', tool: 'update_app_settings', args: { patch: { weightKg: 81 } } },
    { text: 'وريني يوم ٢٠٢٧-٠١-٠٥', tool: 'get_day', args: { dateIso: '2027-01-05' } },
    { text: 'سجل العادات آخر ٣ أيام', tool: 'get_history', args: { metric: 'habits', rangeDays: 3 } },
    { text: 'حد شحن البطارية عندي كام', tool: 'get_settings', args: { path: 'appSettings.phoneChargeLimitPct' } },
    { text: 'فاكر أنا قلت إيه عن الاجتماعات', tool: 'search_memory', args: { query: 'اجتماعات' } },
    { text: 'إيه اللي شغال دلوقتي', tool: 'get_live_status', args: {} },
  ];
}

export const examplesFor = (tools: readonly string[], today = '2026-12-22'): LocalExample[] =>
  localExamples(today).filter((example) => tools.includes(example.tool));
