import { absoluteBedtime, morningSleepStart } from './sleepHabitWindow';
import { dayDawnMin, resolveSuhoorStartMin } from './dawnGuard';
import {
  CreativeActivityItem, CreativeActivityPlacement, CreativeCadence, DailyRhythmPlan,
  DynamicHabit, DynamicHabitAnchor, FreeTimeSlot, FreeWindow, GeoLocation,
  GoogleCalendarEventItem, HydrationScheduleSlot, LifeProfile,
  MedicationFastingPolicy, MedicationItem, MemoryCategory, MemoryItem, PrayerTimeItem,
  ResolvedHabitPlacement, ScheduleBlock, SeasonalSleepGuidance, SeasonalSleepMode,
  SeasonalSleepPhase, SeasonalSleepPlan, TodayCalendarMeta, TomorrowAlertInfo, WeatherHydrationInfo,
} from '../../types/dayrhythm';
import {
  calculateEgyptianPrayerTimes, formatMinutes12h, formatMinutes24h,
  formatTime24To12h, getSpecialFastDay, parseIsoToTimeZoneInfo,
} from '../prayerEngine';
import { durationForward, formatDurationAr, wrap1440 } from './constants';
import { foldSpan, prayerSpans, shownGuardFrom } from '../prayer/prayerSpans';
import { parseTime24Minutes } from './freeWindows';
import { SLEEP_TAIL_BLOCK_ID, type DayTimelineLockedBlock, type LockedInterval } from './timelineTypes';

export { resolveSuhoorStartMin };

type TimelineLockedInterval = LockedInterval & {
  prayerGuard?: { endMin: number; reasonAr: string };
};

export function buildLockedIntervalsAndBlocks(
  prayers: PrayerTimeItem[],
  plan: DailyRhythmPlan,
  profile: LifeProfile,
  weekday: number | undefined = plan.weekday
): { lockedBlocks: DayTimelineLockedBlock[]; collisionIntervals: TimelineLockedInterval[] } {
  const lockedBlocks: DayTimelineLockedBlock[] = [];
  const collisionIntervals: TimelineLockedInterval[] = [];

  const bed = wrap1440(plan.bedtimeMin);
  const wake = wrap1440(plan.wakeMin);
  const sleepLabel = `(${formatMinutes12h(bed, 'ar')} – ${formatMinutes12h(wake, 'ar')})`;

  // This morning's sleep ends at today's wake; `wake` is tomorrow's.
  const dawn = wrap1440(dayDawnMin(plan));
  const morningStart = morningSleepStart(plan);
  const tonight = absoluteBedtime(plan);
  const nightWall = (startMin: number, endMin: number) => {
    if (startMin < endMin) collisionIntervals.push({
      kind: 'sleep', startMin, endMin, reasonAr: `يتعارض مع النوم الليلي ${sleepLabel}`,
    });
  };
  nightWall(morningStart, dawn);
  nightWall(tonight, 1440);

  // Display only, one night per slice: this morning's tail ends on today's wake (Suhoor when fasting),
  // tonight's block is the in-bed span to midnight. Same bounds as the walls above: gap 0, no wrap.
  const fajrMin = prayers.find((p) => p.id === 'fajr')?.adhanMinutes ?? 4 * 60 + 45;
  const tailEnd = plan.isFastingToday ? Math.min(dawn, resolveSuhoorStartMin(plan, profile, fajrMin)) : dawn;
  const sleepBlock = (id: string, titleAr: string, startMin: number, endMin: number) => {
    if (endMin > startMin) lockedBlocks.push({
      id, kind: 'sleep', titleAr, emoji: '🛏️', startMin, endMin, durationMin: endMin - startMin,
      isLocked: true, subtitleAr: plan.seasonalSleep?.phaseLabelAr ?? 'نوم محمي',
    });
  };
  sleepBlock(SLEEP_TAIL_BLOCK_ID, 'تتمة النوم', morningStart, tailEnd);
  sleepBlock('locked_seasonal_sleep', 'النوم الليلي الموسمي', tonight, 1440);

  const restSpans: Array<[number, number]> = [];
  if (tailEnd > morningStart) restSpans.push([morningStart, tailEnd]);
  if (1440 > tonight) restSpans.push([tonight, 1440]);

  if (plan.isFastingToday) {
    const suhoorStart = resolveSuhoorStartMin(plan, profile, fajrMin);
    if (fajrMin > suhoorStart) {
      restSpans.push([suhoorStart, fajrMin]);
      collisionIntervals.push({
        kind: 'suhoor',
        startMin: suhoorStart,
        endMin: fajrMin,
        reasonAr: `يتعارض مع وقت السحور (${formatMinutes12h(suhoorStart, 'ar')} – ${formatMinutes12h(fajrMin, 'ar')})`,
      });
      lockedBlocks.push({
        id: 'locked_suhoor',
        kind: 'suhoor',
        titleAr: 'السحور',
        emoji: '🍽️',
        startMin: suhoorStart,
        endMin: fajrMin,
        durationMin: fajrMin - suhoorStart,
        isLocked: true,
        subtitleAr: 'وجبة الصيام المحمية',
      });
    }
  }

  const hasPostFajr =
    typeof plan.postFajrStartMin === 'number' &&
    typeof plan.postFajrDurationMin === 'number' &&
    plan.postFajrDurationMin > 0;
  if (hasPostFajr) restSpans.push([plan.postFajrStartMin!, plan.postFajrStartMin! + plan.postFajrDurationMin!]);

  const hasQailulah = plan.qailulahStartMin !== null && plan.qailulahDurationMin > 0;
  if (hasQailulah) restSpans.push([plan.qailulahStartMin!, plan.qailulahStartMin! + plan.qailulahDurationMin]);

  const emojiById = new Map(prayers.map((p) => [p.id, p.emojiPair || '🕌']));
  for (const span of prayerSpans(prayers, profile, weekday)) {
    const adhanMod = ((span.adhan % 1440) + 1440) % 1440;
    const endMod = ((span.end % 1440) + 1440) % 1440;
    const reasonAr = `يتعارض مع صلاة ${span.nameAr} (${formatMinutes12h(adhanMod, 'ar')} – ${formatMinutes12h(endMod, 'ar')})`;
    const guardPieces = foldSpan(span.guardFrom, span.adhan);
    const guardReasonAr = `يتعارض مع فترة الحماية قبل أذان ${span.nameAr} (${formatDurationAr(span.adhan - span.guardFrom)})`;
    for (const [startMin, endMin] of foldSpan(span.guardFrom, span.end)) {
      const guardPiece = guardPieces.find(([start]) => start === startMin);
      collisionIntervals.push({
        kind: 'prayer', startMin, endMin, reasonAr, labelAr: span.nameAr,
        ...(guardPiece && { prayerGuard: { endMin: guardPiece[1], reasonAr: guardReasonAr } }),
      });
    }
    const pieces = foldSpan(shownGuardFrom(span, restSpans), span.end);
    const adhanIdx = pieces.findIndex(([s, e]) => s <= adhanMod && adhanMod < e);
    const primaryIdx = adhanIdx >= 0 ? adhanIdx : 0;
    const emoji = emojiById.get(span.id) ?? '🕌';
    pieces.forEach(([startMin, endMin], idx) => {
      lockedBlocks.push({
        id: idx === primaryIdx ? `locked_prayer_${span.id}` : `locked_prayer_${span.id}_wrap`,
        kind: 'prayer',
        titleAr: `صلاة ${span.nameAr}`,
        emoji,
        startMin,
        endMin,
        durationMin: endMin - startMin,
        afterAdhanMin: span.afterAdhanMin,
        adhanMin: adhanMod,
        prayerEndMin: endMod,
        isLocked: true,
        subtitleAr: `الأذان ${formatMinutes12h(adhanMod, 'ar')}`,
      });
    });
  }

  if (hasPostFajr) {
    const pfStart = plan.postFajrStartMin!;
    const pfEnd = pfStart + plan.postFajrDurationMin!;
    collisionIntervals.push({
      kind: 'nap', postFajrRest: true,
      startMin: pfStart,
      endMin: pfEnd,
      reasonAr: `يتعارض مع راحة ما بعد الفجر (${formatMinutes12h(pfStart, 'ar')} – ${formatMinutes12h(pfEnd, 'ar')})`,
    });
    lockedBlocks.push({
      id: 'locked_post_fajr_sleep',
      kind: 'post_fajr_sleep',
      titleAr: 'راحة تعويضية بعد الفجر',
      emoji: '🛌',
      startMin: pfStart,
      endMin: pfEnd,
      durationMin: plan.postFajrDurationMin!,
      isLocked: true,
      subtitleAr: 'نوم موسمي محمي',
    });
  }

  if (hasQailulah) {
    const qStart = plan.qailulahStartMin!;
    const qEnd = qStart + plan.qailulahDurationMin;
    collisionIntervals.push({
      kind: 'nap',
      startMin: qStart,
      endMin: qEnd,
      reasonAr: `يتعارض مع القيلولة التعويضية (${formatMinutes12h(qStart, 'ar')} – ${formatMinutes12h(qEnd, 'ar')})`,
    });
    lockedBlocks.push({
      id: 'locked_qailulah_nap',
      kind: 'nap',
      titleAr: 'القيلولة التعويضية',
      emoji: '😴',
      startMin: qStart,
      endMin: qEnd,
      durationMin: plan.qailulahDurationMin,
      isLocked: true,
      subtitleAr: 'استراحة محمية',
    });
  }

  lockedBlocks.sort((a, b) => a.startMin - b.startMin);
  return { lockedBlocks, collisionIntervals };
}

export function findLockedCollision(
  startMin: number,
  endMin: number,
  intervals: TimelineLockedInterval[]
): (LockedInterval & { hitsPrePrayerGuard?: true }) | null {
  const safeEnd = Math.max(startMin + 1, endMin);
  for (const iv of intervals) {
    if (startMin < iv.endMin && safeEnd > iv.startMin) {
      if (iv.prayerGuard && startMin < iv.prayerGuard.endMin) {
        return { ...iv, reasonAr: iv.prayerGuard.reasonAr, hitsPrePrayerGuard: true };
      }
      return iv;
    }
  }
  return null;
}

