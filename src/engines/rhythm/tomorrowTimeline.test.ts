import { describe, it, expect } from 'vitest';
import type { DynamicHabit, GeoLocation, GoogleCalendarEventItem, LifeProfile } from '../../types/dayrhythm';
import { DEFAULT_SUNLIGHT_SETTINGS } from '../../types/dayrhythm';
import { DEFAULT_LIFE_PROFILE } from '../lifeRhythmEngine';
import { calculateEgyptianPrayerTimes } from '../prayerEngine';
import { weekdayOfIso } from '../prayer/prayerWindows';
import { buildGridStructure } from '../../components/timeline/timeGridLayout';
import { buildTomorrowTimeline, type BuildTomorrowTimelineInput } from './tomorrowTimeline';

const TZ = 'Africa/Cairo';
const location: GeoLocation = { id: 'cairo', nameAr: 'القاهرة', nameEn: 'Cairo', lat: 30.0444, lng: 31.2357, tzOffsetHours: 2, timeZone: TZ };
const profile: LifeProfile = {
  ...DEFAULT_LIFE_PROFILE,
  workEnabled: false,
  fastingDays: [],
  prayerDurations: { ...DEFAULT_LIFE_PROFILE.prayerDurations!, dhuhr: 30, jumuah: 60 },
};
const THU = '2026-12-03';
const FRI = '2026-12-04';

const habit = (id: string, weekday: number): DynamicHabit => ({
  id, title: id, durationMin: 15, anchor: 'any-free-slot', cadence: 'weekly', daysOfWeek: [weekday], status: 'active', completedDates: [],
} as unknown as DynamicHabit);
const event = (id: string, date: string): GoogleCalendarEventItem => ({
  id, summary: id, start: `${date}T10:00:00+02:00`, end: `${date}T10:30:00+02:00`,
} as GoogleCalendarEventItem);

const build = (patch: Partial<BuildTomorrowTimelineInput> = {}) =>
  buildTomorrowTimeline({ tomorrowIso: FRI, location, timeZone: TZ, profile, ...patch });
const titles = (t: ReturnType<typeof build>) =>
  [...t.model.placedBlocks, ...t.model.unplacedBlocks].map((p) => p.title);
const dhuhr = (t: ReturnType<typeof build>) => t.model.lockedBlocks.find((b) => b.id === 'locked_prayer_dhuhr')!;

describe('buildTomorrowTimeline', () => {
  it('uses tomorrow date for weekday and prayer times', () => {
    const t = build();
    expect(weekdayOfIso(FRI)).toBe(5);
    expect(t.weekday).toBe(5);
    expect(t.plan.weekday).toBe(5);
    expect(t.prayers).toEqual(calculateEgyptianPrayerTimes(location, new Date(`${FRI}T12:00:00Z`), profile.adhanLeadMinutes));
  });

  it("shows Jumu'ah on Friday and a normal Dhuhr otherwise", () => {
    const fri = dhuhr(build());
    const thu = dhuhr(build({ tomorrowIso: THU }));
    expect(fri.titleAr).toContain('الجمعة');
    expect(thu.titleAr).not.toContain('الجمعة');
    expect(fri.afterAdhanMin).toBe(60);
    expect(thu.afterAdhanMin).toBe(30);
  });

  it('includes sleep, wake and water from the tomorrow plan', () => {
    const t = build();
    const ids = t.model.lockedBlocks.map((b) => b.id);
    expect(ids).toContain('locked_seasonal_sleep');
    expect(ids.some((id) => id.startsWith('water_cup_'))).toBe(true);
    expect(t.model.wakeMin).toBe(t.plan.dayStartMin);
  });

  it('adds Suhoor when tomorrow is a fasting day', () => {
    const t = build({ profile: { ...profile, fastingDays: [5] } });
    expect(t.plan.isFastingToday).toBe(true);
    expect(t.model.lockedBlocks.map((b) => b.id)).toContain('locked_suhoor');
  });

  it('keeps only habits, tasks and events belonging to tomorrow', () => {
    const t = build({
      habits: [habit('habit-fri', 5), habit('habit-thu', 4)],
      calendarEvents: [event('ev-fri', FRI), event('ev-thu', THU)],
      dayTasks: [
        { id: 'd1', title: 'day-fri', completed: false, scheduledDate: FRI, scheduledTime: '11:00' },
        { id: 'd2', title: 'day-thu', completed: false, scheduledDate: THU, scheduledTime: '11:00' },
        { id: 'd3', title: 'untimed-fri', completed: false, scheduledDate: FRI },
        { id: 'd4', title: 'untimed-thu', completed: false, scheduledDate: THU },
      ],
    });
    const all = titles(t);
    for (const name of ['habit-fri', 'ev-fri', 'day-fri', 'untimed-fri']) expect(all).toContain(name);
    for (const name of ['habit-thu', 'ev-thu', 'day-thu', 'untimed-thu']) expect(all).not.toContain(name);
  });

  it("puts tomorrow's untimed DayTasks in its tray", () => {
    const t = build({ dayTasks: [{ id: 'u1', title: 'untimed', completed: false, scheduledDate: FRI }] });
    expect(t.model.unplacedBlocks.find((u) => u.dayTaskId === 'u1')).toMatchObject({ kind: 'task', conflictKind: 'anchor_unavailable' });
    expect(t.model.placedBlocks.some((p) => p.dayTaskId === 'u1')).toBe(false);
  });

  it('honours the rollover mode for a rolled-over task', () => {
    const dayTasks = [{ id: 'r1', title: 'rolled', completed: false, scheduledDate: FRI, scheduledTime: '11:00', rolledOver: true }];
    expect(build({ dayTasks }).model.unplacedBlocks.find((u) => u.dayTaskId === 'r1')?.requestedStartMin).toBe(660);
    expect(build({ dayTasks, rolloverMode: 'keep_time' }).model.placedBlocks.find((p) => p.dayTaskId === 'r1')?.startMin).toBe(660);
  });

  it('ignores Google Tasks', () => {
    const googleTasks = [{ id: 'g', title: 'g @ 09:00', due: `${FRI}T00:00:00.000Z`, status: 'needsAction' }] as BuildTomorrowTimelineInput['googleTasks'];
    expect(titles(build({ googleTasks }))).not.toContain('g @ 09:00');
  });

  it("places sun habits from tomorrow's own sun sessions", () => {
    const sunHabit = { ...habit('sun-habit', 5), anchor: 'sun-noon' } as DynamicHabit;
    const prayers = build().prayers;
    const dhuhrMin = prayers.find((p) => p.id === 'dhuhr')!.adhanMinutes;
    const start = (events: GoogleCalendarEventItem[] = []) =>
      build({ habits: [sunHabit], sunSettings: DEFAULT_SUNLIGHT_SETTINGS, calendarEvents: events })
        .model.placedBlocks.find((p) => p.habitId === 'sun-habit')?.startMin;
    const jumuahEnd = dhuhrMin + 60;
    expect(start()).toBeGreaterThanOrEqual(jumuahEnd);
    // Only tomorrow's events move the session: one right after Jumu'ah pushes it, today's does not.
    const at = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}:00+02:00`;
    const busy = (date: string) => ({ id: date, summary: 'x', start: `${date}T${at(jumuahEnd)}`, end: `${date}T${at(jumuahEnd + 45)}` }) as GoogleCalendarEventItem;
    expect(start([busy(THU)])).toBe(start());
    expect(start([busy(FRI)])).toBeGreaterThanOrEqual(jumuahEnd + 45);
  });

  it('folds no free gap as past', () => {
    const { model } = build();
    const grid = buildGridStructure(model.lockedBlocks, model.placedBlocks, {});
    expect(grid.gaps.length).toBeGreaterThan(0);
    expect(grid.gaps.some((g) => g.folded)).toBe(false);
    // Contrast: the same model folds gaps once a "now" is passed, as Today's grid does.
    const asToday = buildGridStructure(model.lockedBlocks, model.placedBlocks, {}, 23 * 60);
    expect(asToday.gaps.some((g) => g.folded)).toBe(true);
  });
});
