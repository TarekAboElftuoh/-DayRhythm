/**
 * Few-shot examples in the exact shape the grammar allows. The seed set stores flat arguments,
 * which would contradict the schema, so these are written by hand (never copied from the holdout).
 */
import type { LocalExample } from './localPrompt';

const write = (text: string, tool: string, listKey: string, item: Record<string, unknown>, summaryAr: string): LocalExample =>
  ({ text, tool, args: { summaryAr, [listKey]: [item] } });

export const LOCAL_EXAMPLES: readonly LocalExample[] = [
  write('سجل ميعاد مع المحاسب بكرا الساعة ٣ العصر', 'propose_calendar_actions', 'actions',
    { operation: 'create', title: 'ميعاد مع المحاسب', startTime24: '15:00' }, 'إضافة ميعاد مع المحاسب'),
  write('ضيف مهمة أكلم السباك', 'propose_task_actions', 'taskActions',
    { operation: 'create', title: 'أكلم السباك' }, 'إضافة مهمة'),
  write('ضيف دوا ضغط الساعة ٨ الصبح', 'propose_medication_actions', 'medicationActions',
    { operation: 'add', name: 'دوا ضغط', time24: '08:00' }, 'إضافة دوا'),
  write('اتمرنت جيتار ٢٠ دقيقة', 'propose_creative_actions', 'creativeActions',
    { operation: 'create', name: 'جيتار', sessionMinutes: 20 }, 'إضافة نشاط'),
  write('ضيف عادة تمارين الصبح', 'propose_habit_actions', 'habitActions',
    { operation: 'add', title: 'تمارين' }, 'إضافة عادة'),
  write('شربت ٢ كوباية', 'propose_hydration_actions', 'hydrationActions', { operation: 'add_cups', cups: 2 }, 'تسجيل كوبايتين'),
  write('ابدأ تركيز ٢٥ دقيقة', 'propose_focus_actions', 'focusActions', { operation: 'start', minutes: 25 }, 'بدء التركيز'),
  write('أجل المنبه ٥ دقايق', 'propose_alarm_actions', 'alarmActions',
    { operation: 'snooze_active', occurrenceKey: 'KEY', minutes: 5 }, 'تأجيل المنبه'),
  write('اقفل درع الشاشة', 'propose_shield_actions', 'shieldActions', { operation: 'disable' }, 'إيقاف الدرع'),
  write('روقت الأوضة النهارده', 'propose_ritual_actions', 'ritualActions', { operation: 'mark_done', ritualId: 'room_weekly' }, 'تسجيل الطقس'),
  write('افتكر إني بحب أمشي بالليل', 'propose_memory_actions', 'memoryActions',
    { operation: 'add', category: 'general', ruleText: 'بحب أمشي بالليل' }, 'حفظ في الذاكرة'),
  { text: 'وريني يوم ٢٠٢٧-٠١-٠٥', tool: 'get_day', args: { dateIso: '2027-01-05' } },
  { text: 'سجل العادات آخر ٣ أيام', tool: 'get_history', args: { metric: 'habits', rangeDays: 3 } },
];

export const examplesFor = (tools: readonly string[]): LocalExample[] =>
  LOCAL_EXAMPLES.filter((example) => tools.includes(example.tool));
