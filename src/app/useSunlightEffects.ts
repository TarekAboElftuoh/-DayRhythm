import { useCallback, useEffect, useRef } from 'react';
import type React from 'react';
import {
  hasFiredInSession,
  isLiveTransition,
  isOccurrenceDismissed,
} from './alarmOccurrenceGuard';
import type {
  ActiveSanctuaryState,
  DailyRhythmPlan,
  DynamicHabit,
  LifeProfile,
  PrayerTimeItem,
  QuietModeType,
  SunlightSessionId,
  SunlightSettings,
  TaskSoundCategory,
  TravelState,
} from '../types/dayrhythm';
import type { ComputedSunlightSession } from '../engines/sunlightEngine';
import { getDateIsoInTimeZone, getWeekdayInTimeZone } from '../engines/prayerEngine';
import { resolveSunHabitFusions } from '../engines/rhythm/sunHabitFusion';
import { filterTravelPausedHabits } from '../engines/schedule/travelPause';
import { sunlightOccurrenceKey } from './sunlightKeys';

/** Native Android schedules its own sunlight alarms: a web card too would ring twice. */
const nativeOwnsSunlightAlarms = () =>
  Boolean((window as Window & { DayRhythmNative?: { scheduleExactAlarms?: unknown } }).DayRhythmNative?.scheduleExactAlarms);

export interface UseSunlightEffectsParams {
  activeTimeZone: string;
  nowTickMin: number;
  sunlightSettings: SunlightSettings;
  sunlightSessions: ComputedSunlightSession[];
  lowEnergyActive: boolean;
  travelState: TravelState;
  activeSanctuary: ActiveSanctuaryState;
  quietMode: QuietModeType;
  firedReminderKeysRef: React.MutableRefObject<Set<string>>;
  triggerTaskAlert: (title: string, category: TaskSoundCategory, opts?: Record<string, unknown>) => void;
  /** Sun-habit fusion inputs: when a habit fuses with a session, its "start" alert is suppressed here. */
  habits?: DynamicHabit[];
  prayers?: PrayerTimeItem[];
  dailyRhythmPlan?: DailyRhythmPlan;
  lifeProfile?: LifeProfile;
}

export function useSunlightEffects(p: UseSunlightEffectsParams) {
  const prevNowTickMinRef = useRef<number | null>(null);

  const handleSunlightSessionEnd = useCallback(
    (id: SunlightSessionId) => {
      const session = p.sunlightSessions.find((s) => s.id === id);
      if (!session || !session.enabled || session.isCloudBlocked || nativeOwnsSunlightAlarms()) return;
      const todayIso = getDateIsoInTimeZone(p.activeTimeZone);
      const endKey = sunlightOccurrenceKey('end', session, todayIso);
      if (p.firedReminderKeysRef.current.has(endKey)) return;
      p.firedReminderKeysRef.current.add(endKey);
      // The alert card plays the sunlight_end clip itself (resolved from the key): no separate chime.
      p.triggerTaskAlert(session.emoji, 'general', {
        occurrenceKey: endKey,
        privacyEmoji: session.emoji,
        displayTitle: `انتهت جلسة ${session.labelAr}`,
        sourceLabel: 'الأشعة المفيدة',
        description: 'اكتملت مدة التعرّض للشمس اليوم',
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [p.sunlightSessions, p.activeTimeZone, p.triggerTaskAlert]
  );

  useEffect(() => {
    const prevNowMin = prevNowTickMinRef.current;
    prevNowTickMinRef.current = p.nowTickMin;
    if (!p.sunlightSettings.enabled || p.lowEnergyActive || nativeOwnsSunlightAlarms()) return;
    if (p.travelState.active && (p.travelState.deferredCategories?.includes('sunlight') ?? false)) return;
    const todayIso = getDateIsoInTimeZone(p.activeTimeZone);
    // The reminders hook fires the fused habit alert, which replaces that session's start card.
    const fusedSessionIds = new Set<SunlightSessionId>(
      p.habits && p.prayers && p.dailyRhythmPlan
        ? resolveSunHabitFusions({
            habits: filterTravelPausedHabits(p.habits, p.travelState, todayIso),
            todayIso,
            todayWeekday: getWeekdayInTimeZone(p.activeTimeZone),
            isFastingToday: Boolean(p.dailyRhythmPlan.isFastingToday),
            prayers: p.prayers,
            plan: p.dailyRhythmPlan,
            profile: p.lifeProfile,
            sunEnabled: p.sunlightSettings.enabled,
            sunSessions: p.sunlightSessions,
            lowEnergyActive: p.lowEnergyActive,
            sunlightDeferredByTravel: false,
          }).map((f) => f.sessionId)
        : []
    );
    const fireOnce = (occKey: string, atMin: number, maxLagMin: number, emoji: string, displayTitle: string, description: string) => {
      if (
        p.firedReminderKeysRef.current.has(occKey) ||
        !isLiveTransition(prevNowMin, p.nowTickMin, atMin, maxLagMin) ||
        hasFiredInSession(occKey) ||
        isOccurrenceDismissed(occKey)
      ) return;
      p.firedReminderKeysRef.current.add(occKey);
      p.triggerTaskAlert(emoji, 'general', {
        privacyEmoji: emoji,
        displayTitle,
        sourceLabel: 'الأشعة المفيدة',
        description,
        occurrenceKey: occKey,
      });
    };
    for (const session of p.sunlightSessions) {
      if (!session.enabled || session.isCloudBlocked) continue;
      if (p.nowTickMin < session.endMinutes && !fusedSessionIds.has(session.id)) {
        fireOnce(
          sunlightOccurrenceKey('start', session, todayIso), session.startMinutes, 4, session.emoji,
          `ابدأ ${session.labelAr} الآن (${session.durationMinutes} د)`, session.descAr
        );
      }
      fireOnce(
        sunlightOccurrenceKey('end', session, todayIso), session.endMinutes, 1, session.emoji,
        `انتهت جلسة ${session.labelAr}`, 'اكتملت مدة التعرّض للشمس اليوم'
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.sunlightSettings.enabled, p.sunlightSessions, p.nowTickMin, p.activeTimeZone, p.activeSanctuary.type, p.quietMode, p.triggerTaskAlert, p.habits, p.travelState, p.prayers, p.dailyRhythmPlan, p.lifeProfile]);

  return { handleSunlightSessionEnd };
}
