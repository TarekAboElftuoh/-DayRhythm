import { useMemo } from 'react';
import type { HabitMagnet, HabitMagnetPeriod, HabitSunSession, HabitSunSessions } from '../../../types/dayrhythm';
import { formatMinutes12h } from '../../../engines/prayerEngine';
import { prayerPreBuffer } from '../../../engines/prayer/prayerGuard';
import { prayerSpans, type PrayerSpan } from '../../../engines/prayer/prayerSpans';
import { FRIDAY_WEEKDAY, isPrayerDayUsableForLinks, resolvePrayerWindows, weekdayOfIso } from '../../../engines/prayer/prayerWindows';
import { anchorSides, isSunPeriod, type AnchorSide, type MagnetDayContext } from '../../../engines/rhythm/anchorMatrix';
import { dayDawnMin } from '../../../engines/rhythm/dawnGuard';
import { detachTime24, magnetBackupAnchor, magnetPeriodLabelAr, resolveMagnetEdge, type HabitMagnetSlot } from '../../../engines/rhythm/habitMagnet';
import { computeDailySunlightSessions } from '../../../engines/sunlightEngine';
import { haptic } from '../../../services/hapticBridge';
import type { DashboardController } from '../useDashboardController';
import { dialWalls, resolveOtherHabitSlots, wallBands, type DialWallBand } from './dialWalls';
import { linkedDialMin, wrapDayMin } from './habitDialMath';
import { dialAnchorAt, edgeKey, type DialEdge } from './radialDialMath';

export type HabitMagnetProps = Pick<
  DashboardController,
  | 'habitMagnet' | 'setHabitMagnet' | 'previewHabitMagnet' | 'habitAnchor' | 'setHabitAnchor' | 'setHabitFixedTime24'
  | 'prayers' | 'dailyRhythmPlan' | 'lifeProfile' | 'sunlightSessions' | 'todayCairoIso'
> & Partial<Pick<DashboardController, 'habitList' | 'editingHabitId' | 'habitSuhoorPolicy'>> & {
  reminderOnly?: boolean;
};

export type MagnetPeriodOption = { period: HabitMagnetPeriod; labelAr: string; rangeAr: string };
/** `adhan` is the real prayer time; `from` is `adhan - prayerPreBuffer(profile)`; `to` is `adhan + prayerDuration`. */
export type PrayerArc = { period: HabitMagnetPeriod; adhan: number; from: number; to: number };

type PrayerSpanOrWindow = PrayerSpan | ReturnType<typeof resolvePrayerWindows>[number];

/** Single source of truth for dial prayer arcs: exact guard start, exact Adhan, exact prayer window end. */
export function buildPrayerArcs(
  items: ReadonlyArray<PrayerSpanOrWindow>,
  lifeProfile?: DashboardController['lifeProfile'],
): PrayerArc[] {
  const guard = prayerPreBuffer(lifeProfile);
  return items.map((item) =>
    'guardFrom' in item
      ? { period: item.id as HabitMagnetPeriod, adhan: item.adhan, from: item.guardFrom, to: item.end }
      : { period: item.prayer.id as HabitMagnetPeriod, adhan: item.startMin, from: item.startMin - guard, to: item.endMin }
  );
}

/**
 * Sessions the dial shows: one switched off in settings leaves no arc, chip or snap edge. Cloud, travel and quiet
 * days stay (still enabled); so does an off session the edited habit is already linked to.
 */
export function dialSunSessions<T extends Pick<HabitSunSession, 'id' | 'enabled'>>(all: ReadonlyArray<T>, linked?: string): T[] {
  return all.filter((s) => s.enabled !== false || linked?.replace(/-end$/, '') === `sun-${s.id}`);
}

/** Builds the magnet period list in real day order: wake first → prayers/sunlight by elapsed min from wake → sleep last. */
export function buildMagnetPeriods(
  plan: DashboardController['dailyRhythmPlan'],
  prayers: DashboardController['prayers'],
  items: ReadonlyArray<PrayerSpanOrWindow>,
  sessions: ReturnType<typeof computeDailySunlightSessions>,
  weekday?: number,
): MagnetPeriodOption[] {
  const option = (period: HabitMagnetPeriod, from: number, to: number): MagnetPeriodOption => ({
    period,
    labelAr: magnetPeriodLabelAr(period, weekday === FRIDAY_WEEKDAY),
    rangeAr: `${formatMinutes12h(from, 'ar')} – ${formatMinutes12h(to, 'ar')}`,
  });
  const dawn = dayDawnMin(plan);
  const wake: MagnetPeriodOption = { period: 'wake', labelAr: magnetPeriodLabelAr('wake'), rangeAr: formatMinutes12h(dawn, 'ar') };
  const sleep: MagnetPeriodOption = { period: 'sleep', labelAr: magnetPeriodLabelAr('sleep'), rangeAr: formatMinutes12h(plan.bedtimeMin, 'ar') };
  // Out-of-order prayer day: only wake-up and sleep can still be linked.
  if (!isPrayerDayUsableForLinks(prayers)) return [wake, sleep];

  const elapsed = (min: number) => (((min - dawn) % 1440) + 1440) % 1440;
  const timed: Array<{ at: number; opt: MagnetPeriodOption }> = [
    ...items.map((item) => {
      const id = 'guardFrom' in item ? item.id : item.prayer.id;
      const start = 'guardFrom' in item ? item.adhan : item.startMin;
      const end = 'guardFrom' in item ? item.end : item.endMin;
      return { at: elapsed(start), opt: option(id as HabitMagnetPeriod, start, end) };
    }),
    ...sessions.map((s) => ({ at: elapsed(s.startMinutes), opt: option(`sun-${s.id}`, s.startMinutes, s.endMinutes ?? s.startMinutes) })),
  ];
  timed.sort((a, b) => a.at - b.at);
  return [wake, ...timed.map((x) => x.opt), sleep];
}

/**
 * Dial magnet snap edges. When a sun session is temporarily cloudy/off today, fall back to its
 * nominal start/end boundary so dragging to the start or end of a sunlight period still snaps.
 */
export function resolveDialEdges(
  periods: ReadonlyArray<Pick<MagnetPeriodOption, 'period'>>,
  sessions: ReadonlyArray<HabitSunSession>,
  ctx: MagnetDayContext,
): DialEdge[] {
  return periods.flatMap(({ period }) =>
    anchorSides(period).flatMap((edge) => {
      let min = resolveMagnetEdge({ period, edge }, ctx);
      if (min === null && isSunPeriod(period)) {
        const s = sessions.find((x) => x.id === period.slice(4));
        const fallback = s && (edge === 'before' ? s.startMinutes - (s.snoozeMin ?? 0) : s.endMinutes);
        if (typeof fallback === 'number') min = wrapDayMin(fallback);
      }
      return min === null ? [] : [{ period, edge, min }];
    }),
  );
}

/**
 * Why a side cannot be chosen for a recurring habit. Today's temporary sun weather/off-state
 * never locks out "قبل" or "بعد": re-check structural fit against the nominal sun window instead.
 */
export function evaluateSideReason(
  period: HabitMagnetPeriod,
  edge: AnchorSide,
  preview: (magnet: HabitMagnet, sunSessionsOverride?: HabitSunSessions) => HabitMagnetSlot | undefined,
  sessions: ReadonlyArray<HabitSunSession>,
): string | null {
  let blocked = preview({ period, edge })?.blocked;
  if (blocked?.kind === 'anchor_unavailable' && isSunPeriod(period) && sessions.length > 0) {
    const nominal = sessions.map((s) => ({ ...s, enabled: true, isCloudBlocked: false, offReasonAr: undefined }));
    blocked = preview({ period, edge }, nominal)?.blocked;
  }
  return blocked && blocked.kind !== 'suhoor' && blocked.kind !== 'habit' && blocked.kind !== 'anchor_unavailable'
    ? blocked.reasonAr
    : null;
}

/** Periods, dial arcs, drag edges and the bind / detach actions of the habit magnet. */
export function useHabitMagnets({
  habitMagnet, setHabitMagnet, previewHabitMagnet, habitAnchor, setHabitAnchor, setHabitFixedTime24,
  prayers, dailyRhythmPlan, lifeProfile, sunlightSessions, todayCairoIso,
  habitList, editingHabitId, habitSuhoorPolicy, reminderOnly,
}: HabitMagnetProps) {
  const weekday = weekdayOfIso(todayCairoIso) ?? dailyRhythmPlan.weekday;
  const linkedPeriod = habitMagnet?.period ?? habitAnchor;
  const sessions = useMemo(
    () => dialSunSessions(sunlightSessions ?? computeDailySunlightSessions(prayers, null), linkedPeriod),
    [sunlightSessions, prayers, linkedPeriod],
  );
  const spans = useMemo(() => prayerSpans(prayers, lifeProfile, weekday), [prayers, lifeProfile, weekday]);
  const arcs = useMemo<PrayerArc[]>(() => buildPrayerArcs(spans), [spans]);

  const otherSlots = useMemo(
    () => (habitList?.length
      ? resolveOtherHabitSlots(habitList, editingHabitId, { todayIso: todayCairoIso, weekday, prayers, plan: dailyRhythmPlan, profile: lifeProfile, sunSessions: sessions })
      : []),
    [habitList, editingHabitId, todayCairoIso, weekday, prayers, dailyRhythmPlan, lifeProfile, sessions],
  );

  const bands = useMemo<DialWallBand[]>(
    () => wallBands(dialWalls(
      { todayIso: todayCairoIso, weekday, prayers, plan: dailyRhythmPlan, profile: lifeProfile, sunSessions: sessions },
      { suhoorPolicy: habitSuhoorPolicy, reminderOnly, sleepLink: habitMagnet?.period === 'sleep' },
      otherSlots,
    )),
    [todayCairoIso, weekday, prayers, dailyRhythmPlan, lifeProfile, sessions, habitSuhoorPolicy, reminderOnly, habitMagnet?.period, otherSlots],
  );

  const periods = useMemo<MagnetPeriodOption[]>(
    () => buildMagnetPeriods(dailyRhythmPlan, prayers, spans, sessions, weekday),
    [spans, sessions, weekday, prayers, dailyRhythmPlan],
  );

  const slot = habitMagnet ? previewHabitMagnet(habitMagnet) : undefined;

  const baseEdges = useMemo<DialEdge[]>(() => {
    const ctx = { todayIso: todayCairoIso, weekday, prayers, plan: dailyRhythmPlan, profile: lifeProfile, sunSessions: sessions };
    return resolveDialEdges(periods, sessions, ctx);
  }, [periods, todayCairoIso, weekday, prayers, dailyRhythmPlan, lifeProfile, sessions]);

  // A linked prayer or sun edge sits where the habit really is (offset and stacking included); wake and sleep never move.
  // Never overwrite with a placeholder 0..dur slot when today's sun is temporarily unavailable.
  const edges = habitMagnet && slot && habitMagnet.period !== 'wake' && habitMagnet.period !== 'sleep'
    ? baseEdges.map((e) => {
        if (edgeKey(e) !== edgeKey(habitMagnet)) return e;
        if (slot.blocked?.kind === 'anchor_unavailable') {
          const offset = habitMagnet.offsetMin ?? 0;
          return { ...e, min: wrapDayMin(e.edge === 'before' ? e.min - offset : e.min + offset) };
        }
        return { ...e, min: wrapDayMin(e.edge === 'before' ? slot.endMin : slot.startMin) };
      }).map((e) => (habitMagnet.untilPeriod && !slot.blocked && edgeKey(e) === edgeKey({ period: habitMagnet.untilPeriod, edge: 'before' }) ? { ...e, min: wrapDayMin(slot.endMin) } : e))
    : baseEdges;

  /** Why a side has no room (Suhoor is asked about; temporary sun cloud/off never locks out a side). */
  const sideReason = (period: HabitMagnetPeriod, edge: AnchorSide): string | null =>
    evaluateSideReason(period, edge, previewHabitMagnet, sessions);

  const link = (magnet: HabitMagnet) => {
    setHabitMagnet(magnet);
    setHabitAnchor(magnetBackupAnchor(magnet));
    setHabitFixedTime24('');
  };

  /** Keeps today's time as a fixed one. */
  const detach = () => {
    if (!habitMagnet) return;
    const startMin = linkedDialMin(slot, habitMagnet, sessions) ?? slot?.startMin ?? 0;
    const time24 = detachTime24(habitMagnet, startMin);
    const [h, m] = time24.split(':').map(Number);
    setHabitMagnet(null);
    setHabitFixedTime24(time24);
    setHabitAnchor(dialAnchorAt(h * 60 + m, prayers, dailyRhythmPlan));
    haptic('click');
  };

  return { arcs, bands, sessions, periods, edges, slot, sideReason, link, detach };
}
