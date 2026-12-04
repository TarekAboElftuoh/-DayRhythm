import { clampHabitDuration } from './habitLimits';
import { clamp } from './constants';
import { getFreeWindowPeriodLabelAr } from './freeWindows';
import {
  CreativeActivityItem, CreativeActivityPlacement, CreativeCadence, DailyRhythmPlan,
  DynamicHabit, DynamicHabitAnchor, FreeTimeSlot, FreeWindow, GeoLocation,
  GoogleCalendarEventItem, GoogleTaskItem, HydrationScheduleSlot, LifeProfile,
  MedicationFastingPolicy, MedicationItem, MemoryCategory, MemoryItem, PrayerTimeItem,
  ResolvedHabitPlacement, ScheduleBlock, SeasonalSleepGuidance, SeasonalSleepMode,
  SeasonalSleepPhase, SeasonalSleepPlan, TodayCalendarMeta, TomorrowAlertInfo, WeatherHydrationInfo,
} from '../../types/dayrhythm';
import {
  calculateEgyptianPrayerTimes, formatMinutes12h, formatMinutes24h,
  formatTime24To12h, getSpecialFastDay, parseIsoToTimeZoneInfo,
} from '../prayerEngine';
import { findLockedCollision } from './timelineIntervals';
import { classifyScientificTaskEnergy, type DayTimelineSuggestedSlot, type LockedInterval } from './timelineTypes';

export function mapMinutesToHabitAnchor(
  startMin: number,
  prayers: PrayerTimeItem[],
  plan: DailyRhythmPlan
): DynamicHabitAnchor {
  const fajr = prayers.find((p) => p.id === 'fajr')?.adhanMinutes ?? 4 * 60 + 45;
  const sunrise = prayers.find((p) => p.id === 'sunrise')?.adhanMinutes ?? plan.sunriseMin;
  const dhuhr = prayers.find((p) => p.id === 'dhuhr')?.adhanMinutes ?? 12 * 60;
  const asr = prayers.find((p) => p.id === 'asr')?.adhanMinutes ?? 15 * 60 + 15;
  const maghrib = prayers.find((p) => p.id === 'maghrib')?.adhanMinutes ?? plan.maghribMin;
  const isha = prayers.find((p) => p.id === 'isha')?.adhanMinutes ?? 19 * 60 + 30;

  // Before wake-up (e.g. 00:30) is still last night; after a Suhoor wake it is already the dawn period.
  if (startMin < Math.min(fajr, plan.dayStartMin)) return 'after-isha';
  if (startMin < sunrise) return 'after-fajr';
  if (startMin < sunrise + 75) return 'sunrise-light';
  if (startMin < dhuhr) return 'duha';
  if (startMin < asr) return 'after-dhuhr';
  if (startMin < Math.max(asr + 30, maghrib - 75)) return 'after-asr';
  if (startMin < maghrib) return 'pre-maghrib';
  if (startMin < isha) return 'after-maghrib';
  return 'after-isha';
}

export function claimFreeInterval(
  remaining: FreeWindow[],
  winIdx: number,
  startMin: number,
  durationMin: number,
  prayers: PrayerTimeItem[],
  plan: DailyRhythmPlan,
  focusBufferMin = 0
): void {
  const win = remaining[winIdx];
  const endMin = startMin + durationMin;
  const beforeEnd = Math.max(win.startMin, startMin - focusBufferMin);
  const afterStart = Math.min(win.endMin, endMin + focusBufferMin);
  const replacements: FreeWindow[] = [];
  if (beforeEnd - win.startMin >= 1) {
    replacements.push({
      startMin: win.startMin,
      endMin: beforeEnd,
      durationMin: beforeEnd - win.startMin,
      label: win.label,
    });
  }
  if (win.endMin - afterStart >= 1) {
    replacements.push({
      startMin: afterStart,
      endMin: win.endMin,
      durationMin: win.endMin - afterStart,
      label: getFreeWindowPeriodLabelAr(afterStart, prayers, plan),
    });
  }
  remaining.splice(winIdx, 1, ...replacements);
}

/**
 * Picks the highest-scoring scientific free window for a task/habit without overlapping
 * locked blocks, respecting:
 * - Deep focus: morning / post-Fajr / Duha peak, never in Wind-Down Zone (45-60m before bedtime),
 *   avoiding last 2h before Maghrib on fasting days, and enforcing 15m focus buffer.
 * - Exercise: never within 2h of bedtime; on fasting days prefers ~1h before Maghrib.
 */
export function pickScientificFreeSlot(params: {
  title: string;
  durationMin: number;
  remainingWindows: FreeWindow[];
  prayers: PrayerTimeItem[];
  plan: DailyRhythmPlan;
  deepWorkRanges?: Array<[number, number]>;
  claim?: boolean;
}): DayTimelineSuggestedSlot | null {
  const { title, remainingWindows, prayers, plan, deepWorkRanges = [], claim = false } = params;
  const dur = clampHabitDuration(params.durationMin || 30);
  const energy = classifyScientificTaskEnergy(title);
  const sunrise = prayers.find((p) => p.id === 'sunrise')?.adhanMinutes ?? plan.sunriseMin;
  const dhuhr = prayers.find((p) => p.id === 'dhuhr')?.adhanMinutes ?? 12 * 60;
  const maghrib = prayers.find((p) => p.id === 'maghrib')?.adhanMinutes ?? plan.maghribMin;
  const bedtime = plan.bedtimeMin > plan.wakeMin ? plan.bedtimeMin : 1440;
  const windDownStart = plan.seasonalSleep?.windDownStartMin ?? Math.max(plan.wakeMin, bedtime - 55);
  const exerciseCutoff = Math.max(plan.wakeMin, bedtime - 120);
  const fastingDipStart = maghrib - 120;
  const focusBuffer = energy === 'deep_focus' ? 15 : 0;

  let bestScore = -Infinity;
  let bestWinIdx = -1;
  let bestStart = 0;
  let bestNote = 'ضمن نوافذ الفراغ المتاحة بعيداً عن الأوقات المحمية';

  const hasDeepBufferConflict = (s: number, e: number): boolean => {
    if (energy !== 'deep_focus') return false;
    return deepWorkRanges.some(([ds, de]) => s < de + 15 && e + 15 > ds);
  };

  for (let i = 0; i < remainingWindows.length; i++) {
    const win = remainingWindows[i];
    if (win.endMin - win.startMin < dur) continue;

    // Candidate starts inside this window: window start, after-deep-buffer start, and pre-Maghrib exercise start
    const candidateStarts = new Set<number>([win.startMin]);
    if (energy === 'deep_focus') {
      for (const [, de] of deepWorkRanges) {
        if (de + 15 >= win.startMin && de + 15 + dur <= win.endMin) {
          candidateStarts.add(de + 15);
        }
      }
    }
    if (energy === 'exercise' && plan.isFastingToday) {
      const preMaghribTarget = Math.max(win.startMin, maghrib - 60 - Math.round(dur / 2));
      if (preMaghribTarget + dur <= win.endMin) {
        candidateStarts.add(preMaghribTarget);
      }
    }

    for (const candStart of candidateStarts) {
      const candEnd = candStart + dur;
      if (candStart < win.startMin || candEnd > win.endMin) continue;

      if (energy === 'deep_focus' && candEnd > windDownStart) continue;
      if (energy === 'exercise' && candEnd > exerciseCutoff) continue;
      if (hasDeepBufferConflict(candStart, candEnd)) continue;

      let score = 100 - candStart / 30; // slight preference for earlier clean slots
      let note = 'أفضل نافذة فراغ متوافقة مع الإيقاع الحيوي';

      if (energy === 'deep_focus') {
        if (candStart >= sunrise && candEnd <= dhuhr) {
          score += 60;
          note = 'ذروة التركيز الصباحية (بعد الشروق والضحى)';
        } else if (candStart >= plan.wakeMin && candEnd <= sunrise) {
          score += 45;
          note = 'هدوء ما بعد الفجر للعمل العميق';
        }
        if (plan.isFastingToday && candStart < maghrib && candEnd > fastingDipStart) {
          score -= 80;
        }
      } else if (energy === 'exercise') {
        if (plan.isFastingToday && candStart >= maghrib - 75 && candEnd <= maghrib) {
          score += 70;
          note = 'تمرين خفيف قبل المغرب بساعة (~حرق مثالي في الصيام)';
        } else if (candEnd <= exerciseCutoff) {
          score += 30;
          note = 'موعد آمن للتمرين (قبل النوم بأكثر من ساعتين)';
        }
      } else {
        if (candEnd > windDownStart) {
          score -= 25;
        }
        if (plan.isFastingToday && candStart >= fastingDipStart && candEnd <= maghrib) {
          score += 25;
          note = 'مهمة خفيفة مناسبة لمنحنى طاقة ما قبل المغرب';
        }
      }

      if (score > bestScore) {
        bestScore = score;
        bestWinIdx = i;
        bestStart = candStart;
        bestNote = note;
      }
    }
  }

  if (bestWinIdx === -1) return null;

  if (claim) {
    claimFreeInterval(remainingWindows, bestWinIdx, bestStart, dur, prayers, plan, focusBuffer);
    if (energy === 'deep_focus') {
      deepWorkRanges.push([bestStart, bestStart + dur]);
    }
  }

  return {
    startMin: bestStart,
    endMin: bestStart + dur,
    time24: formatMinutes24h(bestStart),
    windowLabel: getFreeWindowPeriodLabelAr(bestStart, prayers, plan),
    suggestedAnchor: mapMinutesToHabitAnchor(bestStart, prayers, plan),
    scientificNoteAr: bestNote,
  };
}

/**
 * Nearest valid slot for one unplaced item: the start closest to `targetStartMin` (earlier or later)
 * that fits the full duration inside a free window, never before `earliestMin`. Searches every
 * window of the day, so a full neighbourhood falls through to the nearest gap elsewhere.
 * Returns null when nothing fits (the UI then locks auto-place for that item).
 */
export function findNearestFreeSlot(params: {
  durationMin: number;
  targetStartMin: number;
  earliestMin: number;
  /** Hard ceiling for the slot's end (wind-down for deep focus, pre-bedtime cutoff for exercise). */
  latestEndMin?: number;
  remainingWindows: FreeWindow[];
  prayers: PrayerTimeItem[];
  plan: DailyRhythmPlan;
  claim?: boolean;
}): DayTimelineSuggestedSlot | null {
  const { targetStartMin, earliestMin, latestEndMin, remainingWindows, prayers, plan } = params;
  const dur = Math.max(1, Math.round(params.durationMin || 30));
  let bestDist = Infinity;
  let bestIdx = -1;
  let bestStart = 0;
  for (let i = 0; i < remainingWindows.length; i++) {
    const win = remainingWindows[i];
    const lo = Math.max(win.startMin, earliestMin);
    const hi = Math.min(win.endMin, latestEndMin ?? Infinity) - dur;
    if (hi < lo) continue;
    const start = Math.min(hi, Math.max(lo, targetStartMin));
    const dist = Math.abs(start - targetStartMin);
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = i;
      bestStart = start;
    }
  }
  if (bestIdx === -1) return null;
  if (params.claim) claimFreeInterval(remainingWindows, bestIdx, bestStart, dur, prayers, plan, 0);
  return {
    startMin: bestStart,
    endMin: bestStart + dur,
    time24: formatMinutes24h(bestStart),
    windowLabel: getFreeWindowPeriodLabelAr(bestStart, prayers, plan),
    suggestedAnchor: mapMinutesToHabitAnchor(bestStart, prayers, plan),
    scientificNoteAr: bestDist === 0 ? 'الوقت المطلوب متاح' : `أقرب نافذة متاحة (${bestDist} د من الموعد)`,
  };
}

/**
 * Builds the 24h vertical day timeline (Wake -> Bedtime) with:
 * - Locked immutable blocks (5 prayers, Suhoor on fasting days, Seasonal Sleep, active Recovery Naps)
 * - Placed movable habits/tasks/events inside valid non-locked slots
 * - `unplacedBlocks` ("تحتاج توظيف") for ANY item colliding with a locked block or unable to fit its anchor
 */
