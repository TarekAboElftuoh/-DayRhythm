import { useCallback, useRef, useState } from 'react';
import type React from 'react';
import type { ActiveSanctuaryState, LifeProfile, PrayerTimeItem, QuietModeType } from '../types/dayrhythm';
import type { UserSettingsPayload } from '../services/cloudState/types';
import { evaluateAudioSanctuary } from '../engines/audioEngine';
import { readSanctuaryOverrideUntilMs, writeSanctuaryOverrideUntilMs } from './sanctuaryOverrideStore';
import { getMinuteTick, useMinuteDerived } from './stores/clockStore';

/** Ending prayer/sleep silence early falls back to a running meeting, not to normal. */
export function resolveActiveSanctuary(
  raw: ActiveSanctuaryState,
  overrideUntilMs: number,
  quietMode: QuietModeType,
  nowMs = Date.now()
): ActiveSanctuaryState {
  if ((raw.type !== 'prayer' && raw.type !== 'sleep') || overrideUntilMs <= nowMs) return raw;
  if (quietMode === 'normal') return { type: 'none', labelAr: 'الوضع العادي', vibrateOnly: false };
  // No prayers and an empty sleep window leaves only the meeting rule.
  return evaluateAudioSanctuary({
    nowMin: 0,
    prayers: [],
    bedtimeMin: 0,
    wakeMin: 0,
    prayerProfile: {},
    meetingActive: true,
    meetingMuteFully: quietMode === 'mute_audio' || quietMode === 'silent_all',
  });
}

export interface UseActiveSanctuaryParams {
  prayers: PrayerTimeItem[];
  bedtimeMin: number;
  wakeMin: number;
  todaySuhoorStartMin?: number | null;
  lifeProfile: LifeProfile;
  oneTimeSilenceMinutes: number;
  quietMode: QuietModeType;
  weekday: number;
  lastScheduledAlarmsJsonRef: React.MutableRefObject<string>;
  lastSyncedCloudAlarmsJsonRef: React.MutableRefObject<string>;
  saveCloudUserSettingsRef: React.MutableRefObject<(patch?: Partial<UserSettingsPayload>) => Promise<void>>;
}

export function useActiveSanctuary(p: UseActiveSanctuaryParams) {
  const {
    prayers, bedtimeMin, wakeMin, todaySuhoorStartMin, lifeProfile, oneTimeSilenceMinutes, quietMode, weekday,
    lastScheduledAlarmsJsonRef, lastSyncedCloudAlarmsJsonRef, saveCloudUserSettingsRef,
  } = p;
  const [sanctuaryOverrideUntilMs, setSanctuaryOverrideUntilMs] = useState<number>(() =>
    readSanctuaryOverrideUntilMs()
  );
  const sanctuaryOverrideUntilMsRef = useRef<number>(sanctuaryOverrideUntilMs);
  sanctuaryOverrideUntilMsRef.current = sanctuaryOverrideUntilMs;

  const evaluateRaw = useCallback(
    (nowMin: number): ActiveSanctuaryState =>
      evaluateAudioSanctuary({
        nowMin,
        prayers,
        bedtimeMin,
        wakeMin,
        todaySuhoorStartMin,
        prayerProfile: lifeProfile,
        oneTimeSilenceMinutes,
        meetingActive: quietMode !== 'normal',
        meetingMuteFully: quietMode === 'mute_audio' || quietMode === 'silent_all',
        weekday,
      }),
    [prayers, bedtimeMin, wakeMin, todaySuhoorStartMin, lifeProfile, weekday, oneTimeSilenceMinutes, quietMode]
  );

  // The override expiry is a clock read too, so it is checked again every minute along with the windows.
  const activeSanctuary: ActiveSanctuaryState = useMinuteDerived(useCallback(
    (nowMin: number) => resolveActiveSanctuary(evaluateRaw(nowMin), sanctuaryOverrideUntilMs, quietMode),
    [evaluateRaw, sanctuaryOverrideUntilMs, quietMode]
  ));

  const handleCancelActiveSanctuaryEarly = useCallback(() => {
    const nowMin = getMinuteTick();
    const { endsAtMin } = evaluateRaw(nowMin);
    const deltaMin =
      endsAtMin !== undefined
        ? endsAtMin >= nowMin ? endsAtMin - nowMin : 1440 - nowMin + endsAtMin
        : 60;
    const untilMs = writeSanctuaryOverrideUntilMs(Date.now() + Math.max(1, deltaMin) * 60_000);
    sanctuaryOverrideUntilMsRef.current = untilMs;
    setSanctuaryOverrideUntilMs(untilMs);
    lastScheduledAlarmsJsonRef.current = '';
    lastSyncedCloudAlarmsJsonRef.current = '';
    void saveCloudUserSettingsRef.current({ sanctuaryOverrideUntilMs: untilMs });
  }, [evaluateRaw, lastScheduledAlarmsJsonRef, lastSyncedCloudAlarmsJsonRef, saveCloudUserSettingsRef]);

  return {
    sanctuaryOverrideUntilMs, setSanctuaryOverrideUntilMs, sanctuaryOverrideUntilMsRef,
    activeSanctuary, handleCancelActiveSanctuaryEarly,
  };
}
