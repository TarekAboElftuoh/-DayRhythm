/** Weeks lived in a row: tasks roll and repeat, stock runs down, habits are ticked, clocks change. Shared by the multiday tests. */
import { expect } from 'vitest';
import type { DayTask, LifeProfile } from '../../../types/dayrhythm';
import { applyRollover, applyTaskPatchesBatch } from '../../../components/dashboard/dayTaskModel';
import { spawnNextInstance } from '../../../components/dashboard/dayTaskRecurrence';
import { applyDose } from '../../../hooks/medications/doseMath';
import { sanitizeDynamicHabit } from '../../../firebase/habitSanitizers';
import { sanitizeMedicationItem } from '../../../firebase/medSanitizers';
import { sanitizeLifeProfile } from '../../../app/sanitizers';
import { classifyAlertRole, policySilences, silenceStateOf } from '../../../app/silencePolicy';
import { evaluateAudioSanctuary } from '../../audio/sanctuary';
import { addDaysToIso } from '../../rhythm/dayContext';
import { doseKeyOf, medDoseKeys } from '../../rhythm/medDayContext';
import { sleepNightOf } from '../../rhythm/sleepHabitWindow';
import { collectUpNextItems } from '../../rhythm/upNextCandidates';
import { rankUpNext } from '../../rhythm/upNextRank';
import { seeded, task } from '../simulation/fixtures.test-helpers';
import { badNumbers, conservationProblems, freeWindowProblems, suggestionProblems, wallProblems } from './invariants.test-helpers';
import { liveOneDay, noTravel, pcRings, phoneAlarms, type LivedDay } from './multiday.test-helpers';
import { CITIES, eventOn, hhmm, type World } from './world.test-helpers';

export const DAYS = 21;
const stockOf = (w: World) => w.meds.map((m) => m.remainingDoses ?? -1);

export function startWorld(seed: number, city: keyof typeof CITIES, iso: string, patch: Partial<LifeProfile>): World {
  const rnd = seeded(seed);
  const location = CITIES[city];
  const timeZone = location.timeZone!;
  const at = (from: number, to: number) => hhmm(from + Math.floor(rnd() * ((to - from) / 5)) * 5);
  const events = Array.from({ length: DAYS + 2 }, (_, d) => d - 1).flatMap((d) => {
    const day = addDaysToIso(iso, d);
    return [
      eventOn(day, timeZone, `lesson${d}`, 600 + (d % 3) * 60, 45),
      ...(d % 5 === 2 ? [eventOn(day, timeZone, `late${d}`, 1320, 170)] : []),
    ];
  });
  const tasks: DayTask[] = [
    ...Array.from({ length: 15 }, (_, i) => task(`t${i}`, {
      scheduledDate: addDaysToIso(iso, Math.floor(rnd() * DAYS)), ...(rnd() < 0.7 ? { scheduledTime: at(300, 1380) } : {}), durationMin: 5 + Math.floor(rnd() * 12) * 5,
    })),
    task('daily', { scheduledDate: iso, scheduledTime: at(500, 1100), durationMin: 15, recurrence: { freq: 'daily', interval: 1 } }),
    task('every3', { scheduledDate: iso, scheduledTime: at(500, 1100), recurrence: { freq: 'daily', interval: 3 } }),
    task('weekly', { scheduledDate: iso, recurrence: { freq: 'weekly', interval: 1 } }),
    task('monthly', { scheduledDate: iso, recurrence: { freq: 'monthly', interval: 1 } }),
    task('prayer', { scheduledDate: iso, prayerAnchor: { ref: 'asr', edge: 'after', offsetMin: 30 }, durationMin: 10, recurrence: { freq: 'daily', interval: 1 } }),
  ];
  const habit = (id: string, extra: object) => sanitizeDynamicHabit({ id, title: id, status: 'active', anchor: 'any-free-slot', durationMin: 20, completedDates: [], ...extra });
  const habits = [
    habit('free', {}), habit('fajr', { anchor: 'after-fajr', durationMin: 10 }), habit('fixed', { fixedTime24: '10:30' }),
    habit('linked', { anchor: 'after-maghrib', magnet: { period: 'maghrib', edge: 'after' }, durationMin: 10 }),
    habit('weekday', { daysOfWeek: [0, 2, 4] }), habit('point', { fixedTime24: '17:00', reminderOnly: true }),
  ];
  const med = (id: string, times24: string[], extra: object) => sanitizeMedicationItem({ id, name: id, time24: times24[0], times24, daysOfWeek: [], ...extra });
  const meds = [
    med('twice', ['08:00', '20:30'], { remainingDoses: 25, refillAlertDays: 4 }), med('noon', ['13:10'], { remainingDoses: 200, fastingPolicy: 'after-maghrib' }),
    med('some', ['16:45'], { daysOfWeek: [1, 4], remainingDoses: -1 }),
  ];
  const profile = sanitizeLifeProfile({ currentTimeZone: timeZone, currentLat: location.lat, currentLng: location.lng, currentCityName: city, ...patch });
  return { seed, iso, location, timeZone, profile, tasks, habits, meds, events, nowMin: 0 };
}

/** What each screen and device says about one day must be the same story. */
function contradictions(w: World, day: LivedDay, promised: Map<string, number>): { problems: string[]; promise: Map<string, number>; rang: number } {
  const problems = [
    ...badNumbers(day.plan, 'plan'), ...badNumbers(day.model), ...conservationProblems({ ...w, tasks: w.tasks.filter((t) => t.scheduledDate === w.iso) }, day), ...wallProblems(w, day),
    ...freeWindowProblems(w, day), ...suggestionProblems(w, day),
  ];
  const phone = phoneAlarms(w, day);
  const today = new Map(phone.filter((a) => a.minute >= 0 && a.minute < 1440).map((a) => [a.key, a.minute]));
  const pc = new Map(pcRings(w, day).filter((r) => r.minute > 0 && !/followup/i.test(r.key)).map((r) => [r.key, r.minute]));
  const night = sleepNightOf(day.plan);
  const asleep = (m: number) => (m >= night.morningStartMin && m < night.dawnMin) || m >= night.tonightMin
    || Boolean(night.coreMin && m >= night.coreMin[0] && m < night.coreMin[1]);
  for (const [key, minute] of pc) if (today.get(key) !== minute && !asleep(minute)) problems.push(`pc rings ${key}@${minute}, phone ${today.get(key)}`);
  for (const [key, minute] of today) if (minute > 0 && pc.get(key) !== minute) problems.push(`phone rings ${key}@${minute}, pc ${pc.get(key)}`);
  // Yesterday's promise for today (prayers, doses, wake) is kept.
  for (const [key, minute] of promised) if (/^(prayer|med|wake)_/.test(key) && today.get(key) !== minute) problems.push(`promised ${key}@${minute}, now ${today.get(key)}`);

  // Nothing done, waiting in the tray or off today rings.
  const onGrid = new Map(day.model.placedBlocks.filter((p) => p.dayTaskId && !p.completed).map((p) => [`daytask_${p.dayTaskId}`, p.startMin]));
  for (const [key, minute] of pc) {
    const id = /^(daytask_.+)_\d{4}-\d{2}-\d{2}_\d+$/.exec(key)?.[1];
    if (id && onGrid.get(id) !== minute) problems.push(`${key} rings but the grid says ${onGrid.get(id)}`);
  }

  // Silence, minute by minute: prayer beats sleep, sleep is the plan's sleep, only prayer rings inside a prayer.
  for (let m = 0; m < 1440; m += 5) {
    const state = evaluateAudioSanctuary({
      nowMin: m, prayers: day.prayers, bedtimeMin: day.plan.bedtimeMin, wakeMin: day.plan.wakeMin, night,
      todaySuhoorStartMin: day.plan.todaySuhoorStartMin, prayerProfile: w.profile, meetingActive: false, weekday: day.weekday,
    });
    if (state.type !== 'prayer' && (state.type === 'sleep') !== asleep(m)) problems.push(`silence at ${m} is ${state.type}, asleep ${asleep(m)}`);
    if (state.type === 'prayer' && (policySilences(classifyAlertRole('prayer_fajr', 'prayer'), silenceStateOf(state)) || !policySilences('other', silenceStateOf(state)))) problems.push(`prayer silence broken at ${m}`);
  }

  // "القادم" never shows something finished or in the tray, and always the earliest thing left.
  for (let m = 5; m < 1440; m += 95) {
    const { main, ordered } = rankUpNext(collectUpNextItems({
      nowMin: m, todayCairoIso: w.iso, activeTimeZone: w.timeZone, blocks: day.blocks, prayers: day.prayers, dailyRhythmPlan: day.plan,
      lifeProfile: w.profile, travelState: noTravel, medications: w.meds, dayTasks: day.ringable,
    }), m);
    // After Isha the list may be empty until the wake-up is near.
    if (!main) { if (m < day.prayers.find((p) => p.id === 'isha')!.alarmMinutes) problems.push(`nothing next at ${m}`); continue; }
    if (ordered.some((i) => i.block.startMin < main.block.startMin)) problems.push(`next at ${m} is not the earliest`);
    if (ordered.some((i) => i.kind === 'task' && !onGrid.has(i.block.id))) problems.push(`next at ${m} lists a task that is not on the grid`);
  }
  return { problems, promise: new Map(phone.filter((a) => a.minute >= 1440 && a.minute < 2880).map((a) => [a.key, a.minute - 1440])), rang: pc.size };
}

export function live(first: World) {
  let w = first;
  let promise = new Map<string, number>();
  const rnd = seeded(first.seed + 99);
  const problems: string[] = [];
  let rang = 0;
  let doses = 0;
  const startStock = stockOf(w);
  const taken = w.meds.map(() => 0);
  for (let d = 0; d < DAYS; d++) {
    const iso = addDaysToIso(first.iso, d);
    w = { ...w, iso, tasks: applyRollover(w.tasks, iso) };
    if (w.tasks.some((t) => !t.completed && t.scheduledDate && t.scheduledDate < iso)) problems.push(`${iso}: a task stayed in the past`);
    for (const series of ['daily', 'every3', 'weekly', 'monthly', 'prayer']) {
      const open = w.tasks.filter((t) => (t.seriesId ?? t.id) === series && !t.completed);
      if (open.length !== 1) problems.push(`${iso}: ${series} has ${open.length} open copies`);
    }
    const day = liveOneDay(w);
    const seen = contradictions(w, day, promise);
    problems.push(...seen.problems.map((p) => `${w.location.id} ${iso}: ${p}`));
    promise = seen.promise;
    rang += seen.rang;

    // The user lives the day: most tasks, doses and habits get done.
    const now = Date.parse(`${iso}T18:00:00Z`);
    for (const t of w.tasks.filter((x) => !x.completed && x.scheduledDate === iso && rnd() < 0.7)) {
      const all = applyTaskPatchesBatch(w.tasks, [{ id: t.id, changes: { completed: true } }], now).nextAll;
      const next = spawnNextInstance(all.find((x) => x.id === t.id)!, all, iso, now);
      w = { ...w, tasks: next ? [next, ...all] : all };
    }
    w = {
      ...w,
      habits: w.habits.map((h) => (rnd() < 0.5 ? { ...h, completedDates: [...h.completedDates, iso] } : h)),
      meds: w.meds.map((m, i) => medDoseKeys(m).reduce((cur, doseKey) => {
        const wanted = (!m.daysOfWeek?.length || m.daysOfWeek.includes(day.weekday)) && rnd() < 0.85;
        if (!wanted) return cur;
        const after = applyDose(cur, { dateIso: iso, todayIso: iso, doseKey, action: 'take', takenAtMs: now });
        if (after !== cur) { taken[i] += 1; doses += 1; }
        expect((after.doseLog?.[iso] ?? []).map(doseKeyOf)).toContain(doseKey);
        return after;
      }, m)),
    };
  }
  stockOf(w).forEach((left, i) => { if (startStock[i] >= 0 && left !== Math.max(0, startStock[i] - taken[i])) problems.push(`stock ${i} is ${left}`); });
  return { problems, rang, doses, end: w };
}
