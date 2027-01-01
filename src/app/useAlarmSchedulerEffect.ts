import { useEffect, useRef, useState } from 'react';
import type React from 'react';
import type { User } from 'firebase/auth';
import type { GeoLocation, GoogleCalendarEventItem } from '../types/dayrhythm';
import type { TaskRolloverMode } from '../types/rhythm/dayTask';
import type { DayTaskLike } from '../engines/rhythm/dayTaskTimeline';
import { localBlockMovesSnapshot } from './localBlockMovesStore';
import { syncScheduledAlarmsToCloud } from '../services/cloudState/liveSignals';
import { getAndroidBridge } from '../services/nativeBridgeTypes';
import { cancelSnoozeTimersForTarget } from './alertSnoozeTimers';
import { removeQueuedAlerts } from './alertQueue';
import { purgeStaleSlots } from './purgeStaleSlots';
import { buildExactAlarmBatch, type BuildExactAlarmsInput } from './buildExactAlarms';
import { buildAlarmHorizon } from './exactAlarms/nextDayAlarms';
import { buildNativeMedRules } from './exactAlarms/nativeMedRules';
import { buildPrayerSilenceWindows, buildSleepSilenceWindows } from './exactAlarms/prayerSilenceWindows';

export interface UseAlarmSchedulerEffectParams extends BuildExactAlarmsInput {
  firebaseUser: User | null;
  /** Where tomorrow's prayers are computed. */
  location: GeoLocation;
  /** Shape the sleep of the days ahead. */
  calendarEvents?: GoogleCalendarEventItem[];
  needsAuth: boolean;
  /** Every DayTask: tomorrow's are queued too. */
  allDayTasks: DayTaskLike[];
  rolloverMode: TaskRolloverMode;
  settingsAlarmEpoch: number;
  clientIdRef: React.MutableRefObject<string>;
  snoozeTimersRef: React.MutableRefObject<number[]>;
  closeHabitAlert: (habitId: string) => void;
  lastScheduledAlarmsJsonRef: React.MutableRefObject<string>;
  lastSyncedCloudAlarmsJsonRef: React.MutableRefObject<string>;
}

export function useAlarmSchedulerEffect(p: UseAlarmSchedulerEffectParams): void {
  const [resumeEpoch, setResumeEpoch] = useState(0);
  const previousHabitSlots = useRef<Omit<ReturnType<typeof buildExactAlarmBatch>, 'alarms'> | null>(null);
  const lastMedRulesJsonRef = useRef('');
  const { lastScheduledAlarmsJsonRef } = p;

  // A synced PC batch may have replaced the phone's alarms while hidden: re-send on return.
  useEffect(() => {
    // Phone only: a PC refocus would otherwise write a newer cloud doc that overrides the phone.
    if (!getAndroidBridge()?.scheduleExactAlarms) return;
    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      lastScheduledAlarmsJsonRef.current = '';
      lastMedRulesJsonRef.current = '';
      setResumeEpoch((n) => n + 1);
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [lastScheduledAlarmsJsonRef]);

  useEffect(() => {
    const androidBridge = getAndroidBridge();

    const input = { ...p, ...buildAlarmHorizon({ ...p, localMoves: localBlockMovesSnapshot() }) };
    const batch = buildExactAlarmBatch(input);
    const { alarms, ...slotSchedule } = batch;
    const previous = previousHabitSlots.current;
    if (previous?.habitDate === batch.habitDate) {
      purgeStaleSlots(previous.itemSlots, batch.itemSlots, batch.habitDate, p.snoozeTimersRef);
      const prefix = `habit_${batch.habitDate}_`;
      for (const [key, oldSlot] of Object.entries(previous.habitSlots)) {
        if (batch.habitSlots[key] !== oldSlot) {
          const habitId = key.slice(prefix.length);
          cancelSnoozeTimersForTarget({ habitId }, p.snoozeTimersRef);
          removeQueuedAlerts((item) => item.habitId === habitId);
          p.closeHabitAlert(habitId);
        }
      }
    }
    previousHabitSlots.current = slotSchedule;
    const nativeBatchPayload = JSON.stringify({
      ...batch,
      // Phone only. Include untimed medicines and names outside the alarm horizon.
      voiceMedicationNames: androidBridge ? p.medications.map((med) => med.name) : undefined,
      isFastingToday: Boolean(p.dailyRhythmPlan.isFastingToday),
      activeTargetCups: p.targetCups,
      timeZone: p.activeTimeZone,
      prayerSilence: buildPrayerSilenceWindows(input),
      sleepSilence: buildSleepSilenceWindows(p),
      quiet: { mode: p.quietMode, untilTs: p.quietUntilTs ?? 0 },
    });

    // First, so Android knows which dates this batch covers. A failure here must never hold back the batch.
    if (androidBridge?.syncMedicationRules) {
      try {
        const rules = buildNativeMedRules(input, alarms);
        // Android wipes the rules on sign-out, so another account always sends its own again.
        const sent = `${p.firebaseUser?.uid ?? ''}|${rules}`;
        if (rules && sent !== lastMedRulesJsonRef.current) {
          androidBridge.syncMedicationRules(rules);
          lastMedRulesJsonRef.current = sent;
        }
      } catch { /* ignore */ }
    }

    if (androidBridge?.scheduleExactAlarms && nativeBatchPayload !== p.lastScheduledAlarmsJsonRef.current) {
      try {
        androidBridge.scheduleExactAlarms(nativeBatchPayload);
        p.lastScheduledAlarmsJsonRef.current = nativeBatchPayload;
      } catch { /* ignore */ }
    }

    const cloudBatchJson = JSON.stringify(batch);
    if (p.firebaseUser?.uid && !p.firebaseUser.isAnonymous && cloudBatchJson !== p.lastSyncedCloudAlarmsJsonRef.current) {
      p.lastSyncedCloudAlarmsJsonRef.current = cloudBatchJson;
      void syncScheduledAlarmsToCloud(p.firebaseUser.uid, JSON.stringify(alarms), p.clientIdRef.current, JSON.stringify(slotSchedule));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    p.location, p.calendarEvents, p.lifeProfile, p.dailyRhythmPlan.isFastingTomorrow,
    p.activeTimeZone, p.dailyRhythmPlan.bedtimeMin, p.dailyRhythmPlan.wakeMin, p.dailyRhythmPlan.cupSizeMl,
    p.dailyRhythmPlan.hydrationSlots, p.dailyRhythmPlan.isFastingToday, p.targetCups, p.quietMode,
    p.quietUntilTs, p.adhanOverrideSilent, p.sanctuaryOverrideUntilMs, p.lowEnergyActive,
    p.firebaseUser?.isAnonymous, p.firebaseUser?.uid, p.dayTasks, p.allDayTasks, p.rolloverMode, p.hydrationToday,
    p.includePrayerAnchors, p.lifeProfile.adhanLeadMinutes, p.lifeProfile.defaultSnoozeMinutes,
    p.lifeProfile.enableWakeAlarm, p.dailyRhythmPlan.suhoorStartMin,
    p.dailyRhythmPlan.dayStartMin, p.lifeProfile.suhoorLeadMinutes,
    p.dailyRhythmPlan.postFajrStartMin, p.dailyRhythmPlan.postFajrDurationMin, p.dailyRhythmPlan.qailulahStartMin,
    p.liveBlocks, p.habits, p.resolvedHabits,p.medications, p.needsAuth, p.prayers, p.sunlightSessions, p.sunlightSettings.enabled,
    p.todayCairoIso, p.travelState, p.waterRemindersEnabled, p.settingsAlarmEpoch, resumeEpoch,
    p.lifeProfile.prayerDurations, p.lifeProfile.prayerSilenceMinutes, p.lifeProfile.fajrSilenceMinutes,
    p.lifeProfile.oneTimeSilenceMinutes, p.lifeProfile.oneTimeSilenceDateKey,
  ]);
}
