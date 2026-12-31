import { useEffect, useRef } from 'react';
import { getDateIsoInTimeZone, getWeekdayInTimeZone } from '../engines/prayerEngine';
import { trueNowMs } from '../engines/trueClock';
import { getAndroidBridge } from '../services/nativeBridgeTypes';
import { hasFiredInSession, isLiveTransition, isOccurrenceDismissed } from './alarmOccurrenceGuard';
import {
  checkPrayerReminders,
  checkSolarReminders,
  checkWakeReminder,
} from './reminderCheckers/prayerSolarCheckers';
import { checkCoreWakeReminder, checkNapReminder, checkSleepReminder, checkSuhoorReminder } from './reminderCheckers/sleepSuhoorCheckers';
import {
  checkMedicationReminders,
  checkWaterReminders,
  markLowMedicationRefillKeys,
} from './reminderCheckers/hydrationMedCheckers';
import {
  checkHabitReminders,
  checkLiveBlockReminders,
  checkTaskReminders,
} from './reminderCheckers/blockTaskHabitCheckers';
import type { ReminderCheckCtx, UseRemindersEffectParams } from './reminderCheckers/types';

export type { UseRemindersEffectParams };

export function useRemindersEffect(p: UseRemindersEffectParams): void {
  const prevNowTickMinRef = useRef<number | null>(null);

  useEffect(() => {
    const prevNowMin = prevNowTickMinRef.current;
    const now = new Date(trueNowMs());
    const todayIso = getDateIsoInTimeZone(p.activeTimeZone, now);
    const todayW = getWeekdayInTimeZone(p.activeTimeZone, now);

    const canFireScheduled = (occurrenceKey: string, triggerMin: number, maxLagMin: number): boolean => {
      if (!isLiveTransition(prevNowMin, p.nowTickMin, triggerMin, maxLagMin)) return false;
      if (hasFiredInSession(occurrenceKey) || isOccurrenceDismissed(occurrenceKey)) return false;
      return true;
    };

    const nativeOwnsReminders = Boolean(getAndroidBridge()?.scheduleExactAlarms);
    if (!nativeOwnsReminders) {
      const ctx: ReminderCheckCtx = { todayIso, todayW, canFireScheduled };
      checkPrayerReminders(p, ctx);
      checkWaterReminders(p, ctx);
      checkMedicationReminders(p, ctx);
      checkLiveBlockReminders(p, ctx);
      checkTaskReminders(p, ctx);
      checkWakeReminder(p, ctx);
      checkSuhoorReminder(p, ctx);
      checkSleepReminder(p, ctx);
      checkNapReminder(p, ctx);
      checkCoreWakeReminder(p, ctx);
      checkHabitReminders(p, ctx);
      checkSolarReminders(p, ctx);
    }

    prevNowTickMinRef.current = p.nowTickMin;
    markLowMedicationRefillKeys(p, todayIso);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    p.nowTickMin, p.waterRemindersEnabled, p.dailyRhythmPlan.hydrationSlots,
    p.dailyRhythmPlan.isFastingToday, p.dailyRhythmPlan.cupSizeMl, p.hydrationToday,
    p.medications, p.liveBlocks, p.dayTasks, p.activeTimeZone, p.activeSanctuary.type,
    p.quietMode, p.triggerTaskAlert, p.handleLogWaterCup, p.handleAcknowledgeAudioAlert,
    p.includePrayerAnchors, p.adhanOverrideSilent, p.adhanLeadMinutes, p.lowEnergyActive, p.prayers,
    p.habits, p.resolvedHabits, p.lifeProfile, p.dailyRhythmPlan.dayStartMin,
    p.dailyRhythmPlan.bedtimeMin, p.dailyRhythmPlan.suhoorStartMin,
    p.sunWindowSessions, p.sunlightEnabled,
  ]);
}
