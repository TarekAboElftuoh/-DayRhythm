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
import { getAndroidBridge } from '../services/nativeBridgeTypes';
import { sunlightAlertMetadata, sunStartLineAr } from './sunlightKeys';
import { visibleSunSessions } from '../engines/sunlight/sunlightTimelineBlocks';

/** Native Android schedules its own sunlight alarms: a web card too would ring twice. */
const nativeOwnsSunlightAlarms = () => Boolean(getAndroidBridge()?.scheduleExactAlarms);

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
    if (nativeOwnsSunlightAlarms()) return;
    const sessions = visibleSunSessions(p.sunlightSessions, {
      enabled: p.sunlightSettings.enabled,
      deferredByTravel: p.travelState.active && (p.travelState.deferredCategories?.includes('sunlight') ?? false),
      quietDay: p.lowEnergyActive,
    });
    const todayIso = getDateIsoInTimeZone(p.activeTimeZone);
    const fireOnce = (metadata: ReturnType<typeof sunlightAlertMetadata>, atMin: number, maxLagMin: number, emoji: string, displayTitle: string, description: string) => {
      const occKey = metadata.occurrenceKey;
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
        ...metadata,
      });
    };
    for (const session of sessions) {
      if (p.nowTickMin < session.endMinutes) {
        const alertMin = session.alertMinutes ?? session.startMinutes;
        const lead = session.startMinutes - alertMin;
        fireOnce(
          sunlightAlertMetadata('start', session, todayIso), alertMin, 4 + lead, session.emoji,
          `${sunStartLineAr(session.labelAr, lead)} (${session.durationMinutes} د)`, session.descAr
        );
      }
      fireOnce(
        sunlightAlertMetadata('end', session, todayIso), session.endMinutes, 1, session.emoji,
        `انتهت جلسة ${session.labelAr}`, 'اكتملت مدة التعرّض للشمس اليوم'
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.sunlightSettings.enabled, p.sunlightSessions, p.nowTickMin, p.activeTimeZone, p.activeSanctuary.type, p.quietMode, p.triggerTaskAlert, p.travelState, p.lowEnergyActive]);
}
