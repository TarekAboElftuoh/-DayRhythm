import { doseAxisMin, doseDateAt } from './lateDose';
import { isAcknowledged } from '../../utils/acknowledgedBlocks';
import type {
  DailyRhythmPlan,
  LifeProfile,
  MedicationItem,
  PrayerTimeItem,
  ScheduleBlock,
  TravelDeferrableCategory,
  TravelState,
} from '../../types/dayrhythm';
import type { ComputedSunlightSession } from '../sunlightEngine';
import { FRIDAY_WEEKDAY, ishaAlarmAfterMidnight, resolvePrayerWindows, weekdayOfIso } from '../prayer/prayerWindows';
import { cleanCalendarText } from '../../services/api/blockDisplay';
import { isDoneOn } from '../../utils/completedStore';
import { isDoseInDueWindow } from './doseDueWindow';
import { resolveMedicationDosesForDay } from './medicationSchedule';
import { buildMedDayContext, isDoseTakenOn, isMedActiveOn } from './medDayContext';
import { followUpOccurrenceKey } from './medicationSafety';
import { medOccurrenceKey } from './nativeAlarms';
import type { TimedDayTask } from './dayTaskTimeline';
import { blockKind, SOON_MIN, type UpNextItem, type UpNextKind } from './upNextRank';

/** Prayer blocks for the day, skipping prayers a Google event already covers. */
export function buildPrayerBlocks(args: {
  prayers: PrayerTimeItem[];
  profile: LifeProfile;
  dateIso: string;
  googleBlocks: ScheduleBlock[];
  completedOverrides?: Record<string, boolean>;
}): ScheduleBlock[] {
  const { profile, dateIso, googleBlocks } = args;
  const weekday = weekdayOfIso(dateIso);
  const lead = profile.adhanLeadMinutes;
  return resolvePrayerWindows(args.prayers, profile, weekday)
    .filter(
      ({ prayer: pr }) =>
        !googleBlocks.some(
          (gb) =>
            Math.abs(gb.startMin - pr.alarmMinutes) <= 10 ||
            Math.abs(gb.startMin - pr.adhanMinutes) <= 10 ||
            (gb.emojiPair.includes('🕌') && Math.abs(gb.startMin - pr.alarmMinutes) <= 25)
        )
    )
    // Lead plus window: the alert of a post-midnight Isha may still ring before midnight.
    .map(({ prayer: pr, durationMin }) => ({ pr, spanMin: durationMin + ((pr.adhanMinutes - pr.alarmMinutes + 1440) % 1440) }))
    .map(({ pr, spanMin }) => ({
      id: `prayer_${pr.id}`,
      emojiPair: pr.emojiPair,
      categoryAr: lead > 0 ? `أذان -${lead} د · ${pr.nameAr}` : `أذان ${pr.nameAr}`,
      categoryEn: lead > 0 ? `-${lead}m Adhan · ${pr.nameEn}` : `Adhan · ${pr.nameEn}`,
      startMin: pr.alarmMinutes,
      durationMin: spanMin,
      minDurationMin: spanMin,
      isAnchor: true,
      isFridayRitual: weekday === FRIDAY_WEEKDAY && pr.id === 'dhuhr',
      travelGroup: 'ANCHOR' as const,
      canShiftEvening: false,
      completed: isDoneOn(args.completedOverrides ?? {}, dateIso, `prayer_${pr.id}`) ?? false,
      deleted: false,
      dateIso,
      source: 'prayer' as const,
    }));
}

/** Prayers absent from `known` (the adhan alert is off): "القادم" shows them anyway. */
export function missingPrayerBlocks(
  known: ScheduleBlock[], prayers: PrayerTimeItem[], profile: LifeProfile, dateIso: string
): ScheduleBlock[] {
  const ids = new Set(known.map((b) => b.id));
  // Google events, plus 🕌 blocks of the offline demo (Jumuah has its own id).
  const googleBlocks = known.filter(
    (b) => !b.deleted && !b.isAllDay && (b.source === 'google_calendar' || (b.source !== 'prayer' && b.emojiPair?.includes('🕌')))
  );
  return buildPrayerBlocks({ prayers, profile, dateIso, googleBlocks }).filter((b) => !ids.has(b.id));
}

/** Same rule as the Calm Day alarms/reminders: prayers, anchors and Google events stay. */
export function isCalmDaySuppressedBlock(block: ScheduleBlock): boolean {
  if (block.source === 'prayer') return false;
  return block.id.startsWith('sunlight_') || (!block.isAnchor && block.source !== 'google_calendar');
}

export interface UpNextInput {
  nowMin: number;
  todayCairoIso: string;
  activeTimeZone: string;
  /** Timed schedule: events, prayers, sun sessions. */
  blocks: ScheduleBlock[];
  /** Everything already on today's schedule, when `blocks` was pre-filtered. */
  knownBlocks?: ScheduleBlock[];
  habitBlocks?: ScheduleBlock[];
  prayers: PrayerTimeItem[];
  dailyRhythmPlan: DailyRhythmPlan;
  lifeProfile: LifeProfile;
  travelState: TravelState;
  medications: MedicationItem[];
  dayTasks?: TimedDayTask[];
  /** Today's ticked cups; omitted = no cup items. */
  cupsDone?: boolean[];
  sunlightSessions?: ComputedSunlightSession[];
  acknowledgedBlockIds?: Set<string>;
  /** Injected so the engine stays free of `app/` imports: a dismissed dose leaves "القادم". */
  isOccurrenceDismissed?: (occurrenceKey: string) => boolean;
}

const point = (
  kind: UpNextKind, id: string, emoji: string, title: string, startMin: number, dateIso: string, durationMin = 0
): UpNextItem => ({
  kind,
  // isAnchor: there is no schedule block behind it, so the hero offers no "done" button.
  block: {
    id, emojiPair: emoji, categoryAr: title, startMin, durationMin, minDurationMin: 0, isAnchor: true,
    travelGroup: 'ANCHOR', canShiftEvening: false, completed: false, deleted: false, dateIso,
  },
});

/** Suhoor and wake-up for a morning; one item when they share the minute. */
function morningItems(
  wakeMin: number | undefined, suhoorMin: number | null | undefined, offset: number, dateIso: string
): UpNextItem[] {
  const out: UpNextItem[] = [];
  const merged = suhoorMin != null && suhoorMin === wakeMin;
  if (suhoorMin != null) {
    out.push(point('suhoor', `suhoor_${offset}`, '🍽️', merged ? 'السحور والاستيقاظ' : 'السحور', suhoorMin + offset, dateIso));
  }
  if (!merged && wakeMin != null) out.push(point('wake', `wake_${offset}`, '⏰', 'الاستيقاظ', wakeMin + offset, dateIso));
  return out;
}

/** Every kind of "القادم" candidate, already filtered by completion, travel and Calm Day. */
export function collectUpNextItems(input: UpNextInput): UpNextItem[] {
  const {
    nowMin, todayCairoIso: today, blocks, prayers, dailyRhythmPlan: plan, lifeProfile, travelState,
    medications, dayTasks, cupsDone, acknowledgedBlockIds: ack,
    isOccurrenceDismissed: isDismissed,
  } = input;
  const calm = lifeProfile.lowEnergyDateKey === today;
  const paused = (c: TravelDeferrableCategory) => travelState.active && (travelState.deferredCategories?.includes(c) ?? false);

  // London in July: the 00:17 on today's list was last night's, and tonight's is still to come.
  const isha = prayers.find((p) => p.id === 'isha');
  const lateIsha = Boolean(isha && ishaAlarmAfterMidnight(isha, prayers));

  const scheduled = [...blocks, ...missingPrayerBlocks(input.knownBlocks ?? blocks, prayers, lifeProfile, today)]
    .filter((b) => {
      if (b.completed || b.deleted || b.isAllDay || b.reflowStatus === 'postponed_travel') return false;
      const kind = blockKind(b);
      // Prayers survive a paused calendar.
      if (b.source === 'google_calendar' && kind !== 'prayer' && paused('calendar')) return false;
      if (calm && isCalmDaySuppressedBlock(b)) return false;
      if (kind !== 'sun') return true;
      return !paused('sunlight');
    })
    .map((block): UpNextItem => ({ kind: blockKind(block), block: lateIsha && block.id === 'prayer_isha' && block.startMin + block.durationMin <= nowMin ? { ...block, startMin: block.startMin + 1440 } : block }));

  const items: UpNextItem[] = [
    ...scheduled,
    ...(calm ? [] : input.habitBlocks ?? []).map((block): UpNextItem => ({ kind: 'habit', block })),
    ...morningItems(plan.dayStartMin, plan.todaySuhoorStartMin, 0, today),
    ...morningItems(plan.wakeMin, plan.suhoorStartMin, 1440, today).filter((i) => i.block.startMin - nowMin <= SOON_MIN),
  ];

  if (cupsDone && !paused('water')) {
    const cup = plan.hydrationSlots.find((s, i) => !cupsDone[i] && !(calm && i % 2 === 1) && s.timeMinutes > nowMin);
    if (cup) items.push(point('cup', `cup_${cup.cupIndex}`, '💧', `كوب ماء ${cup.cupIndex}`, cup.timeMinutes, today));
  }

  const medDay = buildMedDayContext({ dateIso: today, prayers, plan, profile: lifeProfile });
  for (const med of medications) {
    if (!isMedActiveOn(med, today, travelState)) continue;
    for (const dose of resolveMedicationDosesForDay(med, medDay).doses) {
      const doseDay = doseDateAt(med, dose, today, nowMin, travelState);
      const ringMin = doseDay === today ? doseAxisMin(dose) : dose.lastNightMin;
      if (ringMin === undefined || !isDoseInDueWindow(ringMin, nowMin) || isDoseTakenOn(med, doseDay, dose.originalTime24)) continue;
      const key = medOccurrenceKey(med.id, dose, doseDay);
      if (isDismissed?.(key) || isDismissed?.(followUpOccurrenceKey(key))) continue;
      items.push(point('dose', `dose_${med.id}_${dose.originalTime24}`, '💊', med.name, ringMin, today));
    }
  }

  if (!paused('tasks') && !calm) {
    for (const dt of dayTasks ?? []) {
      if (dt.completed) continue;
      items.push(point('task', `daytask_${dt.id}`, dt.emoji || '☑️', cleanCalendarText(dt.title) || 'مهمة', dt.startMin, today));
    }
  }

  const seen = new Set<string>();
  return items.filter((i) => {
    if ((ack && isAcknowledged(ack, i.block.id, i.block.startMin)) || seen.has(i.block.id)) return false;
    seen.add(i.block.id);
    return true;
  });
}
