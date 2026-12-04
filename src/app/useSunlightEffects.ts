import { useEffect, useRef } from 'react';
import type React from 'react';
import {
  hasFiredInSession,
  isLiveTransition,
  isOccurrenceDismissed,
} from './alarmOccurrenceGuard';
import type {
  ActiveSanctuaryState,
  QuietModeType,
  SunlightSettings,
  TaskSoundCategory,
  TravelState,
} from '../types/dayrhythm';
import type { ComputedSunlightSession } from '../engines/sunlightEngine';
import { getDateIsoInTimeZone } from '../engines/prayerEngine';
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
}

export function useSunlightEffects(p: UseSunlightEffectsParams) {
  const prevNowTickMinRef = useRef<number | null>(null);

  useEffect(() => {
    const prevNowMin = prevNowTickMinRef.current;
    prevNowTickMinRef.current = p.nowTickMin;
    if (!p.sunlightSettings.enabled || p.lowEnergyActive || nativeOwnsSunlightAlarms()) return;
    if (p.travelState.active && (p.travelState.deferredCategories?.includes('sunlight') ?? false)) return;
    const todayIso = getDateIsoInTimeZone(p.activeTimeZone);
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
      if (p.nowTickMin < session.endMinutes) {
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
  }, [p.sunlightSettings.enabled, p.sunlightSessions, p.nowTickMin, p.activeTimeZone, p.activeSanctuary.type, p.quietMode, p.triggerTaskAlert, p.travelState]);
}
