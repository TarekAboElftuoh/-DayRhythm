import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  buildScreenShieldSyncPayload,
  getActiveScreenShieldState,
  readScreenShieldPrefs,
  SCREEN_SHIELD_CHANGE_EVENT,
  SCREEN_SHIELD_SNOOZE_MS,
  SCREEN_SHIELD_STORAGE_KEY,
  writeScreenShieldPrefs,
  type ActiveScreenShieldState,
  type ScreenShieldPrefs,
  type ScreenShieldSyncPayload,
} from '../engines/screenShieldEngine';
import { trueNowMs } from '../engines/trueClock';
import { DISMISSED_KEYS_EVENT } from '../app/alarmOccurrenceGuard';
import { latestWakeAckMs } from './screenShieldWakeAck';

export interface UseScreenShieldResult {
  prefs: ScreenShieldPrefs;
  payload: ScreenShieldSyncPayload;
  state: ActiveScreenShieldState;
  updatePrefs: (patch: Partial<ScreenShieldPrefs>) => void;
  snoozeOneHour: () => void;
  clearSnooze: () => void;
}

export function useScreenShield(params: {
  bedtimeMin: number;
  wakeMin: number;
  timeZone: string;
  nowTickMin?: number;
  /** Real nights of the plan, for whoever has it (see `nightsAround`). */
  nights?: ReadonlyArray<readonly [number, number]>;
}): UseScreenShieldResult {
  const [prefs, setPrefs] = useState<ScreenShieldPrefs>(() => readScreenShieldPrefs());
  const [minutePulse, setMinutePulse] = useState(0);

  useEffect(() => {
    const syncFromStore = () => setPrefs(readScreenShieldPrefs());
    const onStorage = (e: StorageEvent) => {
      if (e.key === SCREEN_SHIELD_STORAGE_KEY) syncFromStore();
    };
    window.addEventListener(SCREEN_SHIELD_CHANGE_EVENT, syncFromStore);
    window.addEventListener('storage', onStorage);
    const onAlarmAnswered = () => setMinutePulse((n) => n + 1);
    window.addEventListener(DISMISSED_KEYS_EVENT, onAlarmAnswered);
    return () => {
      window.removeEventListener(DISMISSED_KEYS_EVENT, onAlarmAnswered);
      window.removeEventListener(SCREEN_SHIELD_CHANGE_EVENT, syncFromStore);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  useEffect(() => {
    if (params.nowTickMin !== undefined) return;
    // Shield changes must still be evaluated while the document is hidden.
    let timer: number;
    const schedule = () => {
      timer = window.setTimeout(() => {
        setMinutePulse((n) => n + 1);
        schedule();
      }, 60_000);
    };
    schedule();
    return () => window.clearTimeout(timer);
  }, [params.nowTickMin]);

  const nowMs = useMemo(() => {
    void params.nowTickMin;
    void minutePulse;
    return trueNowMs();
  }, [params.nowTickMin, minutePulse]);

  const payload = useMemo(
    () =>
      buildScreenShieldSyncPayload(prefs, {
        bedtimeMin: params.bedtimeMin,
        wakeMin: params.wakeMin,
        timeZone: params.timeZone,
        nowMs,
        nights: params.nights,
        awakeAtMs: latestWakeAckMs(params.timeZone, nowMs),
      }),
    // minutePulse: an alarm answered inside the same minute leaves nowMs unchanged.
    [prefs, params.bedtimeMin, params.wakeMin, params.timeZone, params.nights, nowMs, minutePulse]
  );

  const state = useMemo(() => getActiveScreenShieldState(payload, nowMs), [payload, nowMs]);

  const updatePrefs = useCallback((patch: Partial<ScreenShieldPrefs>) => {
    const next: ScreenShieldPrefs = { ...readScreenShieldPrefs(), ...patch };
    writeScreenShieldPrefs(next);
    setPrefs(next);
  }, []);

  const snoozeOneHour = useCallback(() => {
    updatePrefs({ snoozeUntilEpochMs: trueNowMs() + SCREEN_SHIELD_SNOOZE_MS });
  }, [updatePrefs]);

  const clearSnooze = useCallback(() => {
    updatePrefs({ snoozeUntilEpochMs: 0 });
  }, [updatePrefs]);

  return { prefs, payload, state, updatePrefs, snoozeOneHour, clearSnooze };
}
