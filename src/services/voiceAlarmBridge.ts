export type VoiceCommand = 'done' | 'snooze' | 'dismiss';
export type VoiceMicState = 'granted' | 'denied' | 'blocked';
export type VoiceModelState = 'missing' | 'downloading' | 'ready' | 'error';
export type VoicePhase = 'idle' | 'recording' | 'saving';
export type VoiceAlarmError =
  | 'too_short'
  | 'too_noisy'
  | 'clipped'
  | 'mismatch'
  | 'mic_busy'
  | 'failed';

export interface VoiceCounts {
  done: number;
  snooze: number;
  dismiss: number;
}

export interface VoiceAlarmState {
  v: 1;
  supported: boolean;
  mic: VoiceMicState;
  model: VoiceModelState;
  modelPct?: number;
  enrolled: boolean;
  needsReenroll: boolean;
  phase: VoicePhase;
  counts: VoiceCounts;
  /** Only an explicit false means voice commands really run. Older APKs do not send it and are all trial. */
  testMode?: false;
  error?: VoiceAlarmError;
}

export type VoiceBridgeRequest =
  | { op: 'status' }
  | { op: 'mic.request' }
  | { op: 'model.download' }
  | { op: 'enroll.start' }
  | { op: 'enroll.cancel' }
  | { op: 'enroll.record'; command: VoiceCommand }
  | { op: 'enroll.finish' }
  | { op: 'delete' };

export interface VoiceBridgeHost {
  postMessage: (message: string) => void;
}

export const VOICE_ALARM_EVENT = 'dayrhythm:voice-alarm';
export const VOICE_SAMPLES_PER_COMMAND = 5;
export const VOICE_COMMANDS: readonly VoiceCommand[] = ['done', 'snooze', 'dismiss'];

const VALID_MIC = new Set<VoiceMicState>(['granted', 'denied', 'blocked']);
const VALID_MODEL = new Set<VoiceModelState>(['missing', 'downloading', 'ready', 'error']);
const VALID_PHASE = new Set<VoicePhase>(['idle', 'recording', 'saving']);
const VALID_ERROR = new Set<VoiceAlarmError>([
  'too_short',
  'too_noisy',
  'clipped',
  'mismatch',
  'mic_busy',
  'failed',
]);

function clampInt(value: unknown, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}

/** Reads the Android WebMessageListener object without mutating nativeBridgeTypes.ts. */
export function getVoiceAlarmHost(): VoiceBridgeHost | null {
  if (typeof window === 'undefined') return null;
  const host = (window as unknown as { DayRhythmVoice?: unknown }).DayRhythmVoice;
  if (!host || typeof host !== 'object') return null;
  const postMessage = (host as { postMessage?: unknown }).postMessage;
  return typeof postMessage === 'function' ? (host as VoiceBridgeHost) : null;
}

export function hasVoiceAlarmBridge(): boolean {
  return getVoiceAlarmHost() !== null;
}

/** Sends a versioned contract 3.2 command to the native voice bridge. */
export function sendVoiceCommand(req: VoiceBridgeRequest): boolean {
  const host = getVoiceAlarmHost();
  if (!host) return false;
  try {
    host.postMessage(JSON.stringify({ v: 1, ...req }));
    return true;
  } catch {
    return false;
  }
}

/** Validates and normalizes an incoming dayrhythm:voice-alarm event payload. */
export function parseVoiceAlarmState(raw: unknown): VoiceAlarmState | null {
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!obj || typeof obj !== 'object') return null;
  const rec = obj as Record<string, unknown>;
  if (rec.v !== 1 || typeof rec.supported !== 'boolean') return null;
  if (!VALID_MIC.has(rec.mic as VoiceMicState)) return null;
  if (!VALID_MODEL.has(rec.model as VoiceModelState)) return null;
  if (!VALID_PHASE.has(rec.phase as VoicePhase)) return null;
  if (typeof rec.enrolled !== 'boolean' || typeof rec.needsReenroll !== 'boolean') return null;

  const rawCounts = rec.counts && typeof rec.counts === 'object'
    ? (rec.counts as Record<string, unknown>)
    : {};
  const counts: VoiceCounts = {
    done: clampInt(rawCounts.done, 0, VOICE_SAMPLES_PER_COMMAND),
    snooze: clampInt(rawCounts.snooze, 0, VOICE_SAMPLES_PER_COMMAND),
    dismiss: clampInt(rawCounts.dismiss, 0, VOICE_SAMPLES_PER_COMMAND),
  };

  const state: VoiceAlarmState = {
    v: 1,
    supported: rec.supported,
    mic: rec.mic as VoiceMicState,
    model: rec.model as VoiceModelState,
    enrolled: rec.enrolled,
    needsReenroll: rec.needsReenroll,
    phase: rec.phase as VoicePhase,
    counts,
  };
  if (rec.testMode === false) state.testMode = false;
  if (typeof rec.modelPct === 'number' && Number.isFinite(rec.modelPct)) {
    state.modelPct = clampInt(rec.modelPct, 0, 100);
  }
  if (typeof rec.error === 'string' && VALID_ERROR.has(rec.error as VoiceAlarmError)) {
    state.error = rec.error as VoiceAlarmError;
  }
  return state;
}

/** Subscribes to native dayrhythm:voice-alarm state updates. */
export function subscribeVoiceAlarm(onState: (state: VoiceAlarmState) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<unknown>).detail;
    const parsed = parseVoiceAlarmState(detail);
    if (parsed) onState(parsed);
  };
  window.addEventListener(VOICE_ALARM_EVENT, handler);
  return () => window.removeEventListener(VOICE_ALARM_EVENT, handler);
}
