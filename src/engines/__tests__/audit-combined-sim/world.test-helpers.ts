/** Seeded worlds: a random but valid user, place, date and full day of items, built through the app's own sanitizers. */
import { sanitizeLifeProfile } from '../../../app/sanitizers';
import { sanitizeDynamicHabit } from '../../../firebase/habitSanitizers';
import { sanitizeMedicationItem } from '../../../firebase/medSanitizers';
import { migrateDayTask } from '../../../components/dashboard/dayTaskModel';
import { selectTimedDayTasksOn, selectUntimedDayTasksOn } from '../../rhythm/dayTaskTimeline';
import { calendarEventsToBlocks } from '../../rhythm/calendarEventBlocks';
import { addDaysToIso, buildDayContext } from '../../rhythm/dayContext';
import { buildDayTimelineModel } from '../../rhythm/timelineBuilder';
import { zonedMinuteToEpochMs } from '../../rhythm/zonedAlarmTime';
import { calendarHardBlocks, calendarTailBlocks } from '../../sunlight/calendarHardBlocks';
import type {
  DayTask, DynamicHabit, GeoLocation, GoogleCalendarEventItem, LifeProfile, MedicationItem,
} from '../../../types/dayrhythm';
import { seeded } from '../simulation/fixtures.test-helpers';

export const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

const city = (id: string, lat: number, lng: number, timeZone: string): GeoLocation =>
  ({ id, nameAr: id, nameEn: id, lat, lng, tzOffsetHours: 0, timeZone });

export const CITIES = {
  cairo: city('cairo', 30.0444, 31.2357, 'Africa/Cairo'),
  makkah: city('makkah', 21.4225, 39.8262, 'Asia/Riyadh'),
  kolkata: city('kolkata', 22.5726, 88.3639, 'Asia/Kolkata'),
  jakarta: city('jakarta', -6.2088, 106.8456, 'Asia/Jakarta'),
  newYork: city('newYork', 40.7128, -74.006, 'America/New_York'),
  london: city('london', 51.5074, -0.1278, 'Europe/London'),
  sydney: city('sydney', -33.8688, 151.2093, 'Australia/Sydney'),
  oslo: city('oslo', 59.9139, 10.7522, 'Europe/Oslo'),
} satisfies Record<string, GeoLocation>;

/** Ordinary days, Ramadan 2026, both Cairo clock changes, Friday, month, leap and year ends. */
export const DATES = [
  '2026-01-14', '2026-02-20', '2026-03-03', '2026-03-19', '2026-04-23', '2026-04-24', '2026-05-01', '2026-06-21',
  '2026-08-31', '2026-10-29', '2026-10-30', '2026-12-31', '2027-01-01', '2028-02-28', '2028-02-29',
];

export interface World {
  seed: number;
  iso: string;
  location: GeoLocation;
  timeZone: string;
  profile: LifeProfile;
  tasks: DayTask[];
  habits: DynamicHabit[];
  meds: MedicationItem[];
  events: GoogleCalendarEventItem[];
  nowMin: number;
}

export function eventOn(iso: string, timeZone: string, id: string, startMin: number, durationMin: number): GoogleCalendarEventItem {
  const at = zonedMinuteToEpochMs(iso, startMin, timeZone);
  return {
    id, summary: `موعد ${id}`, description: '',
    start: new Date(at).toISOString(), end: new Date(at + durationMin * 60_000).toISOString(),
  };
}

const TITLES = ['شراء خبز', 'مذاكرة فصل', 'تمرين خفيف', 'اتصال بالبنك', 'كتابة تقرير', 'مشي', 'ترتيب المكتب'];
const PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] as const;
const ANCHORS = ['after-fajr', 'duha', 'after-dhuhr', 'after-asr', 'after-maghrib', 'after-isha', 'any-free-slot'] as const;

export function makeWorld(seed: number, patch: Partial<World> = {}, size = { tasks: 25, habits: 6, meds: 4, events: 2 }): World {
  const rnd = seeded(seed * 7919 + 13);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rnd() * list.length)];
  const step = (from: number, to: number) => from + Math.floor(rnd() * ((to - from) / 5 + 1)) * 5;
  const location = patch.location ?? pick(Object.values(CITIES));
  const timeZone = location.timeZone!;
  const iso = patch.iso ?? pick(DATES);
  const profile = patch.profile ?? sanitizeLifeProfile({
    currentTimeZone: timeZone, currentLat: location.lat, currentLng: location.lng, currentCityName: location.nameAr,
    weightKg: step(50, 120), heightCm: step(150, 200), cupSizeMl: pick([200, 250, 330, 500]),
    fastingDays: rnd() < 0.3 ? [1, 4] : [], suhoorLeadMinutes: step(30, 90), sleepTargetMinutes: step(300, 540),
    sleepStrategy: pick<LifeProfile['sleepStrategy']>(['night_only_strict', 'biphasic_qailulah', 'anchor_early_bed']),
    adhanLeadMinutes: pick([0, 5, 10, 30]), workEnabled: rnd() < 0.5,
    workStart24: pick(['09:00', '08:30', '22:00']), workEnd24: pick(['17:00', '14:00', '06:00']),
    sleepDebtMinutes: pick([0, 0, 90, 240]),
    prayerDurations: { fajr: step(30, 50), dhuhr: step(20, 30), asr: step(20, 30), maghrib: step(20, 30), isha: step(20, 30), jumuah: step(40, 60) },
  });
  const tasks = Array.from({ length: size.tasks }, (_, i) => migrateDayTask({
    id: `t${i}`, title: `${pick(TITLES)} ${i}`, completed: rnd() < 0.12, scheduledDate: iso, createdAt: i + 1, updatedAtMs: i + 1,
    priority: pick(['high', 'medium', 'low']), durationMin: pick([0, 5, 15, 20, 25, 45, 60, 90]),
    ...(rnd() < 0.6 ? { scheduledTime: hhmm(step(0, 1435)) } : {}),
    ...(rnd() < 0.15 ? { allowOverlap: true } : {}),
    ...(rnd() < 0.12 ? { prayerAnchor: { ref: pick(PRAYERS), edge: pick(['before', 'after'] as const), offsetMin: step(0, 60) } } : {}),
    ...(rnd() < 0.1 ? { rolledOver: true } : {}),
  }, `t${i}`));
  const habits = Array.from({ length: size.habits }, (_, i) => sanitizeDynamicHabit({
    id: `h${i}`, title: `${pick(TITLES)} عادة ${i}`, status: 'active', anchor: pick(ANCHORS), durationMin: step(5, 60), completedDates: [],
    ...pick([
      {}, {}, {}, { fixedTime24: hhmm(step(420, 1200)) }, { fixedTime24: hhmm(step(420, 1200)), reminderOnly: true }, { completedDates: [iso] },
      { magnet: { period: pick(PRAYERS), edge: 'after' as const, offsetMin: step(0, 20) } },
      { dailyOverrides: { [iso]: { startMin: step(420, 1200), durationMin: 15, unplaced: false, updatedAtMs: 1 } } },
    ]),
  }));
  const meds = Array.from({ length: size.meds }, (_, i) => sanitizeMedicationItem({
    id: `med${i}`, name: `دواء ${i}`, time24: hhmm(step(300, 1380)), daysOfWeek: [], remainingDoses: pick([-1, 1, 2, 20]),
    fastingPolicy: pick<NonNullable<MedicationItem['fastingPolicy']>>(['auto-nearest', 'before-fajr', 'after-maghrib', 'skip', 'unchanged']),
  }));
  const events = Array.from({ length: size.events }, (_, i) => eventOn(iso, timeZone, `e${i}`, step(0, 1410), pick([30, 45, 60, 120, 180])));
  return { seed, iso, location, timeZone, profile, tasks, habits, meds, events, nowMin: step(0, 1435), ...patch };
}

/** The day as the live app builds it: context, blocks, then the timeline model. */
export function buildDay(w: World, nowMin: number | null = w.nowMin) {
  const prevIso = addDaysToIso(w.iso, -1);
  const ctx = buildDayContext({
    iso: w.iso, location: w.location, timeZone: w.timeZone, profile: w.profile,
    eventBusy: [...calendarHardBlocks(w.events, w.iso, w.timeZone), ...calendarTailBlocks(w.events, w.iso, w.timeZone)],
    yesterdayEventBusy: [...calendarHardBlocks(w.events, prevIso, w.timeZone), ...calendarTailBlocks(w.events, prevIso, w.timeZone)],
  });
  const anchorCtx = { prayers: ctx.prayers, profile: w.profile, weekday: ctx.weekday };
  const timed = selectTimedDayTasksOn(w.tasks, w.iso, 'tray', anchorCtx);
  const untimed = selectUntimedDayTasksOn(w.tasks, w.iso, 'tray', anchorCtx);
  const blocks = calendarEventsToBlocks(w.events, w.iso, w.timeZone);
  const model = buildDayTimelineModel({
    prayers: ctx.prayers, plan: ctx.plan, profile: w.profile, habits: w.habits, medications: w.meds, blocks,
    dayTasks: timed, untimedDayTasks: untimed, calendarEvents: w.events,
    todayIso: w.iso, weekday: ctx.weekday, timeZone: w.timeZone, nowMin: nowMin ?? undefined,
  });
  return { ...ctx, model, blocks, timed, untimed };
}

export type BuiltDay = ReturnType<typeof buildDay>;

export const overlapsAny = ([from, to]: [number, number], busy: ReadonlyArray<[number, number]>): boolean =>
  busy.some(([s, e]) => from < e && s < to);
