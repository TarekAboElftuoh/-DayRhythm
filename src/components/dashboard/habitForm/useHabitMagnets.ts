import { useMemo } from 'react';
import type { HabitMagnet, HabitMagnetPeriod } from '../../../types/dayrhythm';
import { formatMinutes12h } from '../../../engines/prayerEngine';
import { prayerPreBuffer } from '../../../engines/prayer/prayerGuard';
import { FRIDAY_WEEKDAY, isPrayerDayUsableForLinks, resolvePrayerWindows, weekdayOfIso } from '../../../engines/prayer/prayerWindows';
import { anchorSides, type AnchorSide } from '../../../engines/rhythm/anchorMatrix';
import { dayDawnMin } from '../../../engines/rhythm/dawnGuard';
import { detachTime24, magnetBackupAnchor, magnetPeriodLabelAr, resolveMagnetEdge } from '../../../engines/rhythm/habitMagnet';
import { computeDailySunlightSessions } from '../../../engines/sunlightEngine';
import { haptic } from '../../../services/hapticBridge';
import type { DashboardController } from '../useDashboardController';
import { dialAnchorAt, edgeKey, type DialEdge } from './radialDialMath';

export type HabitMagnetProps = Pick<
  DashboardController,
  | 'habitMagnet' | 'setHabitMagnet' | 'previewHabitMagnet' | 'setHabitAnchor' | 'setHabitFixedTime24'
  | 'prayers' | 'dailyRhythmPlan' | 'lifeProfile' | 'sunlightSessions' | 'todayCairoIso'
>;

export type MagnetPeriodOption = { period: HabitMagnetPeriod; labelAr: string; rangeAr: string };
export type PrayerArc = { period: HabitMagnetPeriod; from: number; to: number };

/** Builds the magnet period list in real day order: wake first → prayers/sunlight by elapsed min from wake → sleep last. */
export function buildMagnetPeriods(
  plan: DashboardController['dailyRhythmPlan'],
  prayers: DashboardController['prayers'],
  windows: ReturnType<typeof resolvePrayerWindows>,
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
    ...windows.map((w) => ({ at: elapsed(w.startMin), opt: option(w.prayer.id as HabitMagnetPeriod, w.startMin, w.endMin) })),
    ...sessions.map((s) => ({ at: elapsed(s.startMinutes), opt: option(`sun-${s.id}`, s.startMinutes, s.endMinutes ?? s.startMinutes) })),
  ];
  timed.sort((a, b) => a.at - b.at);
  return [wake, ...timed.map((x) => x.opt), sleep];
}

/** Periods, dial arcs, drag edges and the bind / detach actions of the habit magnet. */
export function useHabitMagnets({
  habitMagnet, setHabitMagnet, previewHabitMagnet, setHabitAnchor, setHabitFixedTime24,
  prayers, dailyRhythmPlan, lifeProfile, sunlightSessions, todayCairoIso,
}: HabitMagnetProps) {
  const weekday = weekdayOfIso(todayCairoIso) ?? dailyRhythmPlan.weekday;
  const sessions = useMemo(() => sunlightSessions ?? computeDailySunlightSessions(prayers, null), [sunlightSessions, prayers]);
  const windows = useMemo(() => resolvePrayerWindows(prayers, lifeProfile, weekday), [prayers, lifeProfile, weekday]);

  const arcs = useMemo<PrayerArc[]>(() => {
    const guard = prayerPreBuffer(lifeProfile);
    return windows.map((w) => ({ period: w.prayer.id as HabitMagnetPeriod, from: Math.max(0, w.startMin - guard), to: w.endMin }));
  }, [windows, lifeProfile]);

  const periods = useMemo<MagnetPeriodOption[]>(
    () => buildMagnetPeriods(dailyRhythmPlan, prayers, windows, sessions, weekday),
    [windows, sessions, weekday, prayers, dailyRhythmPlan],
  );

  const slot = habitMagnet ? previewHabitMagnet(habitMagnet) : undefined;

  const baseEdges = useMemo<DialEdge[]>(() => {
    const ctx = { todayIso: todayCairoIso, weekday, prayers, plan: dailyRhythmPlan, profile: lifeProfile, sunSessions: sessions };
    return periods.flatMap(({ period }) =>
      anchorSides(period).flatMap((edge) => {
        const min = resolveMagnetEdge({ period, edge }, ctx);
        return min === null ? [] : [{ period, edge, min }];
      })
    );
  }, [periods, todayCairoIso, weekday, prayers, dailyRhythmPlan, lifeProfile, sessions]);

  // A linked prayer or sun edge sits where the habit really is (offset and stacking included); wake and sleep never move.
  const edges = habitMagnet && slot && habitMagnet.period !== 'wake' && habitMagnet.period !== 'sleep'
    ? baseEdges.map((e) =>
        edgeKey(e) === edgeKey(habitMagnet) ? { ...e, min: e.edge === 'before' ? slot.endMin : slot.startMin } : e
      ).map((e) => (habitMagnet.untilPeriod && !slot.blocked && edgeKey(e) === edgeKey({ period: habitMagnet.untilPeriod, edge: 'before' }) ? { ...e, min: slot.endMin } : e))
    : baseEdges;

  /** Why a side has no room today (Suhoor is asked about instead, never disabled). */
  const sideReason = (period: HabitMagnetPeriod, edge: AnchorSide): string | null => {
    const blocked = previewHabitMagnet({ period, edge })?.blocked;
    return blocked && blocked.kind !== 'suhoor' && blocked.kind !== 'habit' ? blocked.reasonAr : null;
  };

  const link = (magnet: HabitMagnet) => {
    setHabitMagnet(magnet);
    setHabitAnchor(magnetBackupAnchor(magnet));
    setHabitFixedTime24('');
  };

  /** Keeps today's time as a fixed one. */
  const detach = () => {
    if (!habitMagnet) return;
    const time24 = detachTime24(habitMagnet, slot?.startMin ?? 0);
    const [h, m] = time24.split(':').map(Number);
    setHabitMagnet(null);
    setHabitFixedTime24(time24);
    setHabitAnchor(dialAnchorAt(h * 60 + m, prayers, dailyRhythmPlan));
    haptic('click');
  };

  return { arcs, sessions, periods, edges, slot, sideReason, link, detach };
}
