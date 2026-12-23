/** Test-only: one realistic day (Wednesday 23 December 2026, 14:30 in Cairo) and a fake native engine. */
import { calculateEgyptianPrayerTimes } from '../../engines/prayerEngine';
import { computeDailyRhythmPlan, DEFAULT_LIFE_PROFILE } from '../../engines/lifeRhythmEngine';
import { DEFAULT_SUNLIGHT_SETTINGS } from '../../types/dayrhythm';
import type { DayTask, GoogleCalendarEventItem } from '../../types/dayrhythm';
import type { GeminiDayState } from '../localReadState';
import { AI_EVENTS, type AiLlmChunk, type AiOpArgs } from '../native/aiBridgeTypes';
import type { LocalState } from './liveState';

export const NOW = new Date('2026-12-23T12:30:00Z');
export const TODAY = '2026-12-23';
export const TOMORROW = '2026-12-24';
const timeZone = 'Africa/Cairo';
const location = { id: 'cairo', nameAr: 'القاهرة', nameEn: 'Cairo', lat: 30.04, lng: 31.24, timeZone, tzOffsetHours: 2 };
const prayers = calculateEgyptianPrayerTimes(location, NOW, DEFAULT_LIFE_PROFILE.adhanLeadMinutes);
const plan = computeDailyRhythmPlan(DEFAULT_LIFE_PROFILE, prayers, { todayWeekday: 3, tomorrowWeekday: 4 });

const task = (id: string, title: string, extra: Partial<DayTask> = {}): DayTask =>
  ({ id, title, listId: 'عام', completed: false, priority: 'medium', subtasks: [], createdAt: 1, updatedAtMs: 1, ...extra });
const event = (id: string, summary: string, start: string, end: string): GoogleCalendarEventItem =>
  ({ id, calendarId: 'work-cal', summary, description: '', start, end });

export const day: GeminiDayState = {
  dateIso: TODAY, location, timeZone, plan, prayers, sunSessions: [], sunlightSettings: DEFAULT_SUNLIGHT_SETTINGS, blocks: [],
  hydrationHistory: [{ dateKey: TODAY, labelAr: '', cupsLogged: 3, targetCups: 9, slots: [] }],
  weather: null, sync: { status: 'ok', lastSyncedAt: null, pendingQueueCount: 0 } as unknown as GeminiDayState['sync'],
  runtime: { shield: { enabled: true, snoozeUntilEpochMs: 0 } },
};

export const state: LocalState = {
  timeZone, day,
  settingsSnapshot: { lifeProfile: DEFAULT_LIFE_PROFILE, appSettings: { phoneChargeLimitPct: 80 } },
  events: [
    event('gcal-1', 'اجتماع الشغل', '2026-12-24T11:00:00+02:00', '2026-12-24T12:00:00+02:00'),
    event('gcal-2', 'كشف الأسنان', '2026-12-26T18:00:00+02:00', '2026-12-26T18:30:00+02:00'),
  ],
  tasks: [
    task('task-net', 'دفع فاتورة النت', { scheduledDate: TODAY, scheduledTime: '19:00', dueDate: TODAY, listId: 'بيت' }),
    task('task-doc', 'مراجعة العقد', { scheduledDate: TOMORROW, listId: 'شغل' }),
    task('task-old', 'مراجعة الميزانية', { completed: true, listId: 'شغل' }),
  ],
  medications: [{ id: 'med-1', name: 'كونكور', time24: '09:00', times24: ['09:00'], doseNote: '', takenDateKey: '', calendarEventId: '', remainingDoses: 12 }],
  habits: [
    { id: 'hab-read', title: 'قراءة', status: 'active', anchor: 'after-isha', durationMin: 20, completedDates: [] },
    { id: 'hab-walk', title: 'مشي', status: 'planned', anchor: 'after-asr', durationMin: 30, completedDates: [] },
    { id: 'hab-athkar', title: 'أذكار', status: 'active', anchor: 'after-wake', durationMin: 10, completedDates: [TODAY] },
  ],
  creative: [{ id: 'art-1', name: 'رسم' }],
  memories: [{ id: 'mem-1', category: 'general', ruleText: 'بحب الاجتماعات الصبح', source: 'user' }],
};

/** What the model must emit to run these calls. */
export const execute = (...calls: Array<{ tool: string; args: object }>) => ({ kind: 'execute', calls });

export type Prompt = AiOpArgs['llm.prompt'];
/** A window whose native bridge answers `caps` as ready and passes every prompt to `reply`. */
export function fakeEngine(reply: (prompt: Prompt) => Partial<AiLlmChunk>, platform: 'windows' | 'android' = 'windows') {
  const win = new EventTarget();
  const prompts: Prompt[] = [];
  const emit = (name: string, detail: unknown) => queueMicrotask(() => win.dispatchEvent(new CustomEvent(name, { detail })));
  const postMessage = (raw: string) => {
    const message = JSON.parse(raw);
    if (message.op === 'caps') emit(AI_EVENTS.caps, {
      v: 1, platform, engines: { llm: true, embed: false, stt: false, voiceprint: false }, packs: [{ packId: 'llm-qwen35-4b', state: 'ready' }],
    });
    if (message.op !== 'llm.prompt') return;
    prompts.push(message);
    emit(AI_EVENTS.llmChunk, { reqId: message.reqId, deltaText: '', done: true, finishReason: 'stop', ...reply(message) });
  };
  return { window: Object.assign(win, { DayRhythmAi: { postMessage } }), prompts };
}
