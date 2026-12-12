import { useCallback, useMemo, useRef, useState } from 'react';
import type React from 'react';
import type { ActiveSanctuaryState, LifeProfile, PrayerTimeItem, QuietModeType } from '../types/dayrhythm';
import type { UserSettingsPayload } from '../services/cloudState/types';
import { evaluateAudioSanctuary } from '../engines/audioEngine';
import { readSanctuaryOverrideUntilMs, writeSanctuaryOverrideUntilMs } from './sanctuaryOverrideStore';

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
  nowTickMin: number;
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
  const [sanctuaryOverrideUntilMs, setSanctuaryOverrideUntilMs] = useState<number>(() =>
    readSanctuaryOverrideUntilMs()
  );
  const sanctuaryOverrideUntilMsRef = useRef<number>(sanctuaryOverrideUntilMs);
  sanctuaryOverrideUntilMsRef.current = sanctuaryOverrideUntilMs;

  const rawActiveSanctuary: ActiveSanctuaryState = useMemo(
    () =>
      evaluateAudioSanctuary({
        nowMin: p.nowTickMin,
        prayers: p.prayers,
        bedtimeMin: p.bedtimeMin,
        wakeMin: p.wakeMin,
        todaySuhoorStartMin: p.todaySuhoorStartMin,
        prayerProfile: p.lifeProfile,
        oneTimeSilenceMinutes: p.oneTimeSilenceMinutes,
        meetingActive: p.quietMode !== 'normal',
        meetingMuteFully: p.quietMode === 'mute_audio' || p.quietMode === 'silent_all',
        weekday: p.weekday,
      }),
    [
      p.nowTickMin, p.prayers, p.bedtimeMin, p.wakeMin, p.todaySuhoorStartMin, p.lifeProfile, p.weekday,
      p.oneTimeSilenceMinutes, p.quietMode,
    ]
  );

  const activeSanctuary: ActiveSanctuaryState = useMemo(
    () => resolveActiveSanctuary(rawActiveSanctuary, sanctuaryOverrideUntilMs, p.quietMode),
    [rawActiveSanctuary, sanctuaryOverrideUntilMs, p.quietMode]
  );

  const handleCancelActiveSanctuaryEarly = useCallback(() => {
    const endsAtMin = rawActiveSanctuary.endsAtMin;
    const deltaMin =
      endsAtMin !== undefined
        ? endsAtMin >= p.nowTickMin ? endsAtMin - p.nowTickMin : 1440 - p.nowTickMin + endsAtMin
        : 60;
    const untilMs = writeSanctuaryOverrideUntilMs(Date.now() + Math.max(1, deltaMin) * 60_000);
    sanctuaryOverrideUntilMsRef.current = untilMs;
    setSanctuaryOverrideUntilMs(untilMs);
    p.lastScheduledAlarmsJsonRef.current = '';
    p.lastSyncedCloudAlarmsJsonRef.current = '';
    void p.saveCloudUserSettingsRef.current({ sanctuaryOverrideUntilMs: untilMs });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawActiveSanctuary.endsAtMin, p.nowTickMin]);

  return {
    sanctuaryOverrideUntilMs, setSanctuaryOverrideUntilMs, sanctuaryOverrideUntilMsRef,
    activeSanctuary, handleCancelActiveSanctuaryEarly,
  };
}
