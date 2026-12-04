import { useEffect } from 'react';
import type React from 'react';
import type { User } from 'firebase/auth';
import type { GeoLocation } from '../types/dayrhythm';
import { syncScheduledAlarmsToCloud } from '../services/cloudState/liveSignals';
import { buildExactAlarms, type BuildExactAlarmsInput } from './buildExactAlarms';
import { buildTomorrowAlarmDay } from './exactAlarms/nextDayAlarms';
import { buildPrayerSilenceWindows, buildSleepSilenceWindows } from './exactAlarms/prayerSilenceWindows';

export interface UseAlarmSchedulerEffectParams extends BuildExactAlarmsInput {
  firebaseUser: User | null;
  /** Where tomorrow's prayers are computed. */
  location: GeoLocation;
  needsAuth: boolean;
  settingsAlarmEpoch: number;
  clientIdRef: React.MutableRefObject<string>;
  lastScheduledAlarmsJsonRef: React.MutableRefObject<string>;
  lastSyncedCloudAlarmsJsonRef: React.MutableRefObject<string>;
}

export function useAlarmSchedulerEffect(p: UseAlarmSchedulerEffectParams): void {
  useEffect(() => {
    const androidBridge = (
      window as Window & {
        DayRhythmNative?: { scheduleExactAlarms?: (alarmsJson: string) => void };
      }
    ).DayRhythmNative;

    const timerId = window.setTimeout(() => {
      const slicedAlarms = buildExactAlarms({ ...p, tomorrow: buildTomorrowAlarmDay(p) });
      const alarmsJson = JSON.stringify(slicedAlarms);
      const nativeBatchPayload = JSON.stringify({
        isFastingToday: Boolean(p.dailyRhythmPlan.isFastingToday),
        activeTargetCups: p.targetCups,
        timeZone: p.activeTimeZone,
        alarms: slicedAlarms,
        prayerSilence: buildPrayerSilenceWindows(p),
        sleepSilence: buildSleepSilenceWindows(p),
        quiet: { mode: p.quietMode, untilTs: p.quietUntilTs ?? 0 },
      });

      if (androidBridge?.scheduleExactAlarms && nativeBatchPayload !== p.lastScheduledAlarmsJsonRef.current) {
        p.lastScheduledAlarmsJsonRef.current = nativeBatchPayload;
        try {
          androidBridge.scheduleExactAlarms(nativeBatchPayload);
        } catch { /* ignore */ }
      }

      if (p.firebaseUser?.uid && !p.firebaseUser.isAnonymous && alarmsJson !== p.lastSyncedCloudAlarmsJsonRef.current) {
        p.lastSyncedCloudAlarmsJsonRef.current = alarmsJson;
        void syncScheduledAlarmsToCloud(p.firebaseUser.uid, alarmsJson, p.clientIdRef.current);
      }
    }, 50);

    return () => window.clearTimeout(timerId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    p.location, p.lifeProfile, p.dailyRhythmPlan.isFastingTomorrow,
    p.activeTimeZone, p.dailyRhythmPlan.bedtimeMin, p.dailyRhythmPlan.wakeMin, p.dailyRhythmPlan.cupSizeMl,
    p.dailyRhythmPlan.hydrationSlots, p.dailyRhythmPlan.isFastingToday, p.targetCups, p.quietMode,
    p.quietUntilTs, p.adhanOverrideSilent, p.sanctuaryOverrideUntilMs, p.lowEnergyActive,
    p.firebaseUser?.isAnonymous, p.firebaseUser?.uid, p.googleTasks, p.dayTasks, p.hydrationToday,
    p.includePrayerAnchors, p.lifeProfile.adhanLeadMinutes, p.lifeProfile.defaultSnoozeMinutes,
    p.lifeProfile.enableWakeAlarm, p.dailyRhythmPlan.suhoorStartMin,
    p.dailyRhythmPlan.dayStartMin, p.lifeProfile.suhoorLeadMinutes,
    p.liveBlocks, p.habits, p.resolvedHabits,p.medications, p.needsAuth, p.prayers, p.sunlightSessions, p.sunlightSettings.enabled,
    p.todayCairoIso, p.travelState, p.waterRemindersEnabled, p.settingsAlarmEpoch,
    p.lifeProfile.prayerDurations, p.lifeProfile.prayerSilenceMinutes, p.lifeProfile.fajrSilenceMinutes,
    p.lifeProfile.oneTimeSilenceMinutes, p.lifeProfile.oneTimeSilenceDateKey,
  ]);
}
