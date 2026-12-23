/** Which tools a message is offered, and the one-line argument guide the model sees for each. */
import { normalizePhrase } from '../egyptian/normalize';
import { hasSecondCommand } from '../router/multiIntent';
import { settingsFor } from './settingsKeys';
import { coverage } from './localText';
import { COMMAND } from './localVerbs';
import type { ItemKind, LiveItem } from './liveState';

const words = (list: string) => new RegExp(`(?:^| )(?:و|ف|ب|ل|ع)?(?:ال|لل)?(?:${list})(?= |$)`, 'u');

/** Argument names must be visible: without them the grammar still forces valid JSON, but the details get dropped. */
export const TOOL_GUIDE: Record<string, string> = {
  propose_calendar_actions: 'appointments and meetings. actions:[{operation create|update|delete, title, eventId, dateIso, startTime24, durationMinutes, recurrenceRule, byDays, description}]',
  propose_task_actions: 'to-do tasks, reminders, alarms. To move a task to a list, use update with taskId and taskListId (destination list name). taskActions:[{operation create|update|complete|reopen|delete, title, taskId, taskListId, scheduledDate, scheduledTime, durationMin, priority, recurrence, prayerAnchor, subtasks, notes, clear}]',
  propose_medication_actions: 'medicines. medicationActions:[{operation add|update|remove|mark_taken, name, medicationId, time24, times24, daysOfWeek, courseEndDate, remainingDoses, doseNote}]',
  propose_creative_actions: 'hobbies and projects. creativeActions:[{operation add|update|remove|log_session, name, activityId, cadence, goalCount, sessionMinutes, scheduledTime24}]',
  propose_habit_actions: 'habits. habitActions:[{operation add|update|pause|activate|remove|toggle_today (done today), title, habitId, anchor, durationMin, daysOfWeek}]',
  propose_hydration_actions: 'water cups drunk. hydrationActions:[{operation add_cups|undo_last|set_slot, cups, dateIso}]',
  propose_focus_actions: 'focus session. focusActions:[{operation start|pause|resume|extend5|finish, minutes}]',
  propose_alarm_actions: 'only the alert ringing now. alarmActions:[{operation complete_active|dismiss_active|snooze_active|dismiss_all, minutes 5|10|15}]',
  propose_shield_actions: 'evening screen shield. shieldActions:[{operation enable|disable|snooze|clear_snooze, minutes}]',
  propose_ritual_actions: 'periodic chores: room_weekly (room), pc_biweekly (computer), personal_monthly (self care). ritualActions:[{operation mark_done|postpone, ritualId, days}]',
  propose_memory_actions: 'remember, change or forget a rule about the user. memoryActions:[{operation add|update|remove, memoryId, category, ruleText}]',
  update_app_settings: 'change app settings or profile. patch:{only the settings to change}',
  get_day: 'read one day. dateIso',
  get_history: 'read past days. metric water|meds|habits, rangeDays 1-31',
  get_settings: 'read a setting. path',
  search_memory: 'look up saved memories. query',
  get_live_status: 'read what runs now: alert, focus, shield, water',
};

const TOPICS: ReadonlyArray<[RegExp, string[]]> = [
  [words('ميعاد|معاد|موعد|مواعيد|اجتماع|ميتنج|مقابله|احجز|حجز|احجزلي|تقويم|كالندر|حفله|عزومه|كشف|دكتور|مكالمه|حدث'), ['propose_calendar_actions']],
  [words('مهمه|مهام|مهامي|تاسك|تاسكات|قايمه|قائمه|لسته|ليسته|فكرني|تفكرني|صحيني|تصحيني'), ['propose_task_actions']],
  [words('دوا|دواء|الدوا|ادويه|ادويتي|علاج|علاجي|حبايه|برشامه|جرعه|جرعات|فيتامين|مكمل|مكملات|شريط|علبه|كورس'), ['propose_medication_actions']],
  [words('هوايه|نشاط|انشطه|جيتار|رسم|عزف|كتابه|تصوير|مشروع|اتمرنت|تمرين'), ['propose_creative_actions', 'propose_habit_actions']],
  [words('عاده|عادات|عاداتي|عادتي'), ['propose_habit_actions']],
  [words('ميه|مياه|مايه|كوبايه|كوبايات|كوبايتين|كوب|اكواب|شربت'), ['propose_hydration_actions']],
  [words('تركيز|تايمر|بومودورو|جلسه|ركز|اركز|مذاكره|focus|timer'), ['propose_focus_actions']],
  [words('منبه|تنبيه|المنبه|غفوه|سنوز|رنه|alarm|snooze'), ['propose_alarm_actions', 'propose_task_actions']],
  [words('درع|shield'), ['propose_shield_actions']],
  [words('روقت|تنضيف|تنظيف|نضفت|اوضه|غرفه|كمبيوتر|عنايه|حلاقه|دوريه'), ['propose_ritual_actions']],
  [words('افتكر|احفظ|اعرف|ذاكره|ذاكرتي|انسي|قاعده|فاكر'), ['propose_memory_actions', 'search_memory']],
  [words('سجل|تاريخ|اسبوع|شهر|ايام'), ['get_history']],
  [words('وريني|اعرض|يوم|يومي|جدولي|جدول|ورايا|بكره'), ['get_day']],
];

const KIND_TOOL: Record<ItemKind, string> = {
  event: 'propose_calendar_actions', task: 'propose_task_actions', habit: 'propose_habit_actions',
  med: 'propose_medication_actions', activity: 'propose_creative_actions', memory: 'propose_memory_actions',
};

/**
 * For a message that names no topic. Tools with their own words stay out: offered all of them, the real model
 * once logged a cup of water for "زهقان اوي".
 */
const GENERAL = ['propose_calendar_actions', 'propose_task_actions', 'get_day', 'get_live_status'];

export interface ToolChoice {
  tools: string[];
  settings: string[];
  /** An explicit command about a named topic or item, so the model must pick a tool. */
  certain: boolean;
}

/** What follows is a fact to keep, so a "not" inside it is content. */
export const REMEMBER = /^(?:(?:ممكن|عايزك) )?(?:ت)?(?:افتكر|احفظ|حفظ|فتكر|خليك فاكر) /u;

/** "ضيف عادة شرب مية": the user named the kind of item, so a word inside its title must not offer another tool. */
const ADD_NAMED = /^(?:(?:ممكن|لو سمحت|من فضلك|عايزك|عاوزك|لو|تقدر|يلا|طب|طيب) )*(?:ت|ا)?(?:ضيف|ضف|اضف|اعمل|سجل)(?:لي)? (?:ال)?(?:(عاده)|(مهمه|تاسك)|(دوا|دواء)|(ميعاد|معاد|موعد|حدث|اجتماع)) \S/u;
/** "ممكن تصحيني الساعة 7 الصبح": a reminder with an hour is an order, not a question. */
const WAKE_AT = /^(?:(?:ممكن|لو سمحت|من فضلك|عايزك|عاوزك|لو|تقدر|يلا|طب|طيب) )*ت?(?:صحيني|فكرني|نبهني) (?:.* )?(?:ال)?ساعه \S/u;
const NAMED_TOOLS = ['propose_habit_actions', 'propose_task_actions', 'propose_medication_actions', 'propose_calendar_actions'];

export function chooseTools(text: string, items: readonly LiveItem[] = []): ToolChoice {
  const clean = normalizePhrase(text);
  const named = hasSecondCommand(text) ? undefined : ADD_NAMED.exec(clean)?.slice(1).findIndex(Boolean);
  if (named !== undefined) return { tools: [NAMED_TOOLS[named]], settings: [], certain: true };
  const settings = settingsFor(text, clean);
  const picked = new Set(TOPICS.flatMap(([pattern, tools]) => pattern.test(clean) ? tools : []));
  for (const item of items) {
    if (item.kind !== 'memory' && coverage(item.title, text) >= 0.5) picked.add(KIND_TOOL[item.kind]);
  }
  if (!picked.size && !settings.length) return { tools: [...GENERAL], settings, certain: false };
  // Almost any request can also be a task or an appointment, so those two are always on offer.
  picked.add('propose_task_actions').add('propose_calendar_actions');
  if (settings.length) picked.add('update_app_settings');
  return { tools: Object.keys(TOOL_GUIDE).filter((tool) => picked.has(tool)), settings, certain: COMMAND.test(clean) || REMEMBER.test(clean) || WAKE_AT.test(clean) };
}
