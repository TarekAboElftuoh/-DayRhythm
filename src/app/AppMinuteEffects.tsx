import React, { useEffect, useMemo, useState } from 'react';
import { useCurrentMinuteTick } from './stores/clockStore';
import { useSyncStatus } from './stores/syncStatusStore';
import { useCapsuleTimerState, type CapsuleInput } from './useCapsuleTimerState';
import { useAlarmSchedulerEffect, type UseAlarmSchedulerEffectParams } from './useAlarmSchedulerEffect';
import { useAndroidQuickActionsEffect, type UseAndroidQuickActionsEffectParams } from './useAndroidQuickActionsEffect';
import { useAlertSliderPreferenceSync } from './useAlertSliderPreferenceSync';
import { useBatteryTelemetryEffect, type UseBatteryTelemetryEffectParams } from './useBatteryTelemetryEffect';
import { useFocusAutoStart, type UseFocusAutoStartParams } from './useFocusAutoStart';
import { useNativeLiveStatusEffect, type UseNativeLiveStatusEffectParams } from './useNativeLiveStatusEffect';
import { useRemindersEffect, type UseRemindersEffectParams } from './useRemindersEffect';
import { nightsAround } from '../engines/rhythm/sleepHabitWindow';
import { useScreenShieldSyncEffect } from './useScreenShieldSyncEffect';
import { useSunlightEffects, type UseSunlightEffectsParams } from './useSunlightEffects';
import { useWidgetBridgeEffect, type UseWidgetBridgeEffectParams } from './useWidgetBridgeEffect';

/** Everything that must run each minute, as the app root last rendered it. The clock and sync status are added here. */
export interface MinuteEffectsInput {
  focusAutoStart: Omit<UseFocusAutoStartParams, 'nowTickMin'>;
  reminders: Omit<UseRemindersEffectParams, 'nowTickMin'>;
  sunlight: Omit<UseSunlightEffectsParams, 'nowTickMin'>;
  battery: Omit<UseBatteryTelemetryEffectParams, 'firestoreSynced'>;
  capsule: CapsuleInput;
  quickActions: UseAndroidQuickActionsEffectParams;
  liveStatus: Omit<UseNativeLiveStatusEffectParams, 'capsuleTimerState'>;
  alarms: UseAlarmSchedulerEffectParams;
  widget: Omit<UseWidgetBridgeEffectParams, 'nowTickMin' | 'capsuleTimerState'>;
}

const MinuteEffects: React.FC<{ input: MinuteEffectsInput; nowTickMin: number }> = ({ input, nowTickMin }) => {
  const { capsule, alarms, quickActions } = input;
  const firestoreSynced = useSyncStatus((s) => s.firestoreSynced);
  const capsuleTimerState = useCapsuleTimerState(capsule);
  // A new list each minute: the scheduler re-checks its batch every minute and sends only real changes.
  const sunlightSessions = useMemo(() => {
    void nowTickMin;
    return [...alarms.sunlightSessions];
  }, [alarms.sunlightSessions, nowTickMin]);

  // Same for the next dose: each new object makes the phone's pending actions flush and retry once more.
  const nextMedicationQuick = useMemo(() => {
    void nowTickMin;
    return quickActions.nextMedicationQuick && { ...quickActions.nextMedicationQuick };
  }, [quickActions.nextMedicationQuick, nowTickMin]);

  useAlertSliderPreferenceSync();
  useFocusAutoStart({ ...input.focusAutoStart, nowTickMin });
  useRemindersEffect({ ...input.reminders, nowTickMin });
  useSunlightEffects({ ...input.sunlight, nowTickMin });
  useBatteryTelemetryEffect({ ...input.battery, firestoreSynced });
  useAndroidQuickActionsEffect({ ...quickActions, nextMedicationQuick });
  useNativeLiveStatusEffect({ ...input.liveStatus, capsuleTimerState });
  useAlarmSchedulerEffect({ ...alarms, sunlightSessions });
  const nights = useMemo(() => nightsAround(alarms.dailyRhythmPlan), [alarms.dailyRhythmPlan]);
  useScreenShieldSyncEffect({
    bedtimeMin: alarms.dailyRhythmPlan.bedtimeMin, wakeMin: alarms.dailyRhythmPlan.wakeMin,
    activeTimeZone: alarms.activeTimeZone, nowTickMin, nights,
  });
  useWidgetBridgeEffect({ ...input.widget, capsuleTimerState, nowTickMin });
  return null;
};

/**
 * Runs the per-minute effects without re-rendering the app. Draws nothing.
 *
 * A child's effects run before its parent's, but these need the root's effects first (native listeners, the focus
 * clock anchor). So each root render or tick is handed on from an effect, which React applies after the root's own.
 */
export const AppMinuteEffects: React.FC<{ input: MinuteEffectsInput }> = ({ input }) => {
  const nowTickMin = useCurrentMinuteTick();
  const [settled, setSettled] = useState<{ input: MinuteEffectsInput; nowTickMin: number } | null>(null);
  useEffect(() => { setSettled({ input, nowTickMin }); }, [input, nowTickMin]);
  return settled && <MinuteEffects {...settled} />;
};
