import { getDateIsoInTimeZone } from './prayerEngine';
import { zonedMinuteToEpochMs } from './rhythm/zonedAlarmTime';
import { trueNowMs } from './trueClock';

export interface ScreenShieldStagePayload {
  stage: 0 | 1 | 2 | 3; // 0=reset(wake), 1=shield(-180m), 2=deep(-90m), 3=curfew(-30m)
  startEpochMs: number;
  kelvin: number;       // 6500 | 3400 | 2200 | 1650
  brightnessPct: number;// 100 | 30 | 25 | 10
  grayscale: boolean;   // phone: false,false,true,true | pc: governed by pcGrayscale
  extraDim: boolean;    // stage 3 only
}

export interface ScreenShieldSyncPayload {
  enabled: boolean;
  snoozeUntilEpochMs: number;
  pcGrayscale: boolean;
  stages: ScreenShieldStagePayload[];
}

export interface ScreenShieldPrefs {
  enabled: boolean;
  pcGrayscale: boolean;
  snoozeUntilEpochMs: number;
}

export interface ActiveScreenShieldState {
  activeStage: 0 | 1 | 2 | 3;
  scheduledStage: 0 | 1 | 2 | 3;
  isShieldWindow: boolean;
  isSnoozed: boolean;
  currentStagePayload: ScreenShieldStagePayload | null;
  nextStagePayload: ScreenShieldStagePayload | null;
}

export const SCREEN_SHIELD_STORAGE_KEY = 'dayrhythm_screen_shield_v1';
export const SCREEN_SHIELD_CHANGE_EVENT = 'dayrhythm:screen-shield-change';
export const SCREEN_SHIELD_SNOOZE_MS = 60 * 60_000;

export const DEFAULT_SCREEN_SHIELD_PREFS: ScreenShieldPrefs = {
  enabled: false,
  pcGrayscale: false,
  snoozeUntilEpochMs: 0,
};

interface StageSpec {
  stage: 1 | 2 | 3;
  offsetFromBedMin: number;
  kelvin: number;
  brightnessPct: number;
  grayscale: boolean;
  extraDim: boolean;
}

const EVENING_STAGE_SPECS: readonly StageSpec[] = [
  { stage: 1, offsetFromBedMin: -180, kelvin: 3400, brightnessPct: 30, grayscale: false, extraDim: false },
  { stage: 2, offsetFromBedMin: -90, kelvin: 2200, brightnessPct: 25, grayscale: true, extraDim: false },
  { stage: 3, offsetFromBedMin: -30, kelvin: 1650, brightnessPct: 10, grayscale: true, extraDim: true },
];

export function readScreenShieldPrefs(): ScreenShieldPrefs {
  if (typeof window === 'undefined') return DEFAULT_SCREEN_SHIELD_PREFS;
  try {
    const raw = window.localStorage.getItem(SCREEN_SHIELD_STORAGE_KEY);
    if (!raw) return DEFAULT_SCREEN_SHIELD_PREFS;
    const parsed = JSON.parse(raw) as Partial<ScreenShieldPrefs>;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : DEFAULT_SCREEN_SHIELD_PREFS.enabled,
      pcGrayscale: typeof parsed.pcGrayscale === 'boolean' ? parsed.pcGrayscale : DEFAULT_SCREEN_SHIELD_PREFS.pcGrayscale,
      snoozeUntilEpochMs:
        typeof parsed.snoozeUntilEpochMs === 'number' && Number.isFinite(parsed.snoozeUntilEpochMs)
          ? parsed.snoozeUntilEpochMs
          : 0,
    };
  } catch {
    return DEFAULT_SCREEN_SHIELD_PREFS;
  }
}

export function writeScreenShieldPrefs(next: ScreenShieldPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SCREEN_SHIELD_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(SCREEN_SHIELD_CHANGE_EVENT, { detail: next }));
  } catch {
    // ignore storage errors
  }
}

export function buildScreenShieldStages(params: {
  bedtimeMin: number;
  wakeMin: number;
  timeZone: string;
  nowMs?: number;
  /** Each night by its own [bed, wake] on today's axis; without them one pair stands for all. */
  nights?: ReadonlyArray<readonly [number, number]>;
  /** Last answered wake or Suhoor alarm: a night it falls in is over, wherever the plan now puts the wake. */
  awakeAtMs?: number;
}): ScreenShieldStagePayload[] {
  const nowMs = params.nowMs ?? trueNowMs();
  const durationMin = (params.wakeMin - params.bedtimeMin + 1440) % 1440;
  const nights = params.nights ?? (durationMin <= 0 || durationMin >= 900 ? [] : [-1, 0, 1].map((day) => {
    const bed = params.bedtimeMin + day * 1440;
    return [bed, bed + durationMin] as const;
  }));

  const todayIso = getDateIsoInTimeZone(params.timeZone, new Date(nowMs));
  const at = (min: number) => zonedMinuteToEpochMs(todayIso, min, params.timeZone);

  for (const [bedStartMin, wakeStartMin] of nights) {
    const wakeEpochMs = at(wakeStartMin);
    if (wakeEpochMs <= nowMs) continue;
    const ack = params.awakeAtMs;
    if (ack !== undefined && ack <= nowMs && ack >= at(bedStartMin + EVENING_STAGE_SPECS[0].offsetFromBedMin)) continue;

    const evening: ScreenShieldStagePayload[] = EVENING_STAGE_SPECS.map((spec) => ({
      stage: spec.stage,
      startEpochMs: at(bedStartMin + spec.offsetFromBedMin),
      kelvin: spec.kelvin,
      brightnessPct: spec.brightnessPct,
      grayscale: spec.grayscale,
      extraDim: spec.extraDim,
    }));

    const reset: ScreenShieldStagePayload = {
      stage: 0,
      startEpochMs: wakeEpochMs,
      kelvin: 6500,
      brightnessPct: 100,
      grayscale: false,
      extraDim: false,
    };

    return [...evening, reset];
  }

  return [];
}

export function buildScreenShieldSyncPayload(
  prefs: ScreenShieldPrefs,
  params: Parameters<typeof buildScreenShieldStages>[0]
): ScreenShieldSyncPayload {
  const nowMs = params.nowMs ?? trueNowMs();
  const activeSnooze = prefs.snoozeUntilEpochMs > nowMs ? prefs.snoozeUntilEpochMs : 0;
  return {
    enabled: prefs.enabled,
    snoozeUntilEpochMs: activeSnooze,
    pcGrayscale: prefs.pcGrayscale,
    stages: buildScreenShieldStages({ ...params, nowMs }),
  };
}

export function getActiveScreenShieldState(
  payload: ScreenShieldSyncPayload,
  nowMs: number = trueNowMs()
): ActiveScreenShieldState {
  const empty: ActiveScreenShieldState = {
    activeStage: 0,
    scheduledStage: 0,
    isShieldWindow: false,
    isSnoozed: false,
    currentStagePayload: null,
    nextStagePayload: null,
  };
  if (!payload.enabled || payload.stages.length === 0) return empty;

  const sorted = [...payload.stages].sort((a, b) => a.startEpochMs - b.startEpochMs);
  const firstEvening = sorted.find((s) => s.stage !== 0);
  const resetStage = sorted.find((s) => s.stage === 0);
  if (!firstEvening || !resetStage) return empty;

  const inWindow = nowMs >= firstEvening.startEpochMs && nowMs < resetStage.startEpochMs;
  let current: ScreenShieldStagePayload | null = null;
  for (const s of sorted) {
    if (s.startEpochMs <= nowMs) current = s;
  }
  const scheduledStage = inWindow && current ? current.stage : 0;
  const isSnoozed = inWindow && payload.snoozeUntilEpochMs > nowMs;
  const activeStage = isSnoozed ? 0 : scheduledStage;
  const nextStagePayload = sorted.find((s) => s.startEpochMs > nowMs) ?? null;

  return {
    activeStage,
    scheduledStage,
    isShieldWindow: inWindow,
    isSnoozed,
    currentStagePayload: inWindow ? current : null,
    nextStagePayload,
  };
}

export function formatEpochClock12h(epochMs: number, timeZone: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour12: true,
      hour: 'numeric',
      minute: '2-digit',
    }).formatToParts(new Date(epochMs));
    const hour = parts.find((p) => p.type === 'hour')?.value ?? '12';
    const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';
    const dayPeriod = parts.find((p) => p.type === 'dayPeriod')?.value?.toUpperCase() ?? 'AM';
    return `${hour}:${minute} ${dayPeriod === 'AM' ? 'ص' : 'م'}`;
  } catch {
    return '--:--';
  }
}
