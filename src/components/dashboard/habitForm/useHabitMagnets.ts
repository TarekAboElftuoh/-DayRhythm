import { useMemo } from 'react';
import type { HabitMagnet, HabitMagnetPeriod } from '../../../types/dayrhythm';
import { mapMinutesToHabitAnchor } from '../../../engines/lifeRhythmEngine';
import { formatMinutes12h } from '../../../engines/prayerEngine';
import { prayerPreBuffer } from '../../../engines/prayer/prayerGuard';
import { FRIDAY_WEEKDAY, resolvePrayerWindows, weekdayOfIso } from '../../../engines/prayer/prayerWindows';
import { detachTime24, magnetBackupAnchor, magnetPeriodLabelAr, resolveMagnetEdge } from '../../../engines/rhythm/habitMagnet';
import type { SunAnchor } from '../../../engines/rhythm/sunAnchors';
import { computeDailySunlightSessions } from '../../../engines/sunlightEngine';
import { haptic } from '../../../services/hapticBridge';
import type { DashboardController } from '../useDashboardController';
import { edgeKey, type DialEdge } from './radialDialMath';

export type HabitMagnetProps = Pick<
  DashboardController,
  | 'habitMagnet' | 'setHabitMagnet' | 'previewHabitMagnet' | 'setHabitAnchor' | 'setHabitFixedTime24'
  | 'prayers' | 'dailyRhythmPlan' | 'lifeProfile' | 'sunlightSessions' | 'todayCairoIso'
>;

export type MagnetPeriodOption = { period: HabitMagnetPeriod; labelAr: string; rangeAr: string };
export type PrayerArc = { period: HabitMagnetPeriod; from: number; to: number };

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

  const periods = useMemo<MagnetPeriodOption[]>(() => {
    const option = (period: HabitMagnetPeriod, from: number, to: number): MagnetPeriodOption => ({
      period,
      labelAr: magnetPeriodLabelAr(period, weekday === FRIDAY_WEEKDAY),
      rangeAr: `${formatMinutes12h(from, 'ar')} – ${formatMinutes12h(to, 'ar')}`,
    });
    return [
      ...windows.map((w) => option(w.prayer.id as HabitMagnetPeriod, w.startMin, w.endMin)),
      ...sessions.map((s) => option(`sun-${s.id}`, s.startMinutes, s.endMinutes)),
    ];
  }, [windows, sessions, weekday]);

  const slot = habitMagnet ? previewHabitMagnet(habitMagnet) : undefined;

  const baseEdges = useMemo<DialEdge[]>(() => {
    const ctx = { todayIso: todayCairoIso, weekday, prayers, plan: dailyRhythmPlan, profile: lifeProfile, sunSessions: sessions };
    return periods.flatMap(({ period }) =>
      (['before', 'after'] as const).flatMap((edge) => {
        const min = resolveMagnetEdge({ period, edge }, ctx);
        return min === null ? [] : [{ period, edge, min }];
      })
    );
  }, [periods, todayCairoIso, weekday, prayers, dailyRhythmPlan, lifeProfile, sessions]);

  // The linked edge sits where the habit really is (offset and stacking included).
  const edges = habitMagnet && slot
    ? baseEdges.map((e) =>
        edgeKey(e) === edgeKey(habitMagnet) ? { ...e, min: e.edge === 'before' ? slot.endMin : slot.startMin } : e
      )
    : baseEdges;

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
    setHabitAnchor(mapMinutesToHabitAnchor(h * 60 + m, prayers, dailyRhythmPlan));
    haptic('click');
  };

  /** "معها": the plain sun anchor with its merged alert, not a magnet. */
  const withSun = (anchor: SunAnchor) => {
    setHabitMagnet(null);
    setHabitFixedTime24('');
    setHabitAnchor(anchor);
    haptic('tick');
  };

  const blockedReason = (period: HabitMagnetPeriod, edge: HabitMagnet['edge']): string | null =>
    previewHabitMagnet({ period, edge, offsetMin: habitMagnet?.offsetMin })?.blocked?.reasonAr ?? null;

  return { arcs, sessions, periods, edges, slot, link, detach, withSun, blockedReason };
}
