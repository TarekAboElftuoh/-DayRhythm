export type VoiceMicState = 'granted' | 'denied' | 'blocked';

export interface VoiceAlarmState {
  v: 1;
  supported: boolean;
  mic: VoiceMicState;
  /** Only an explicit false means voice commands really run. Older APKs do not send it and are all trial. */
  testMode?: false;
}

export type VoiceBridgeRequest = { op: 'status' } | { op: 'mic.request' };

export interface VoiceBridgeHost {
  postMessage: (message: string) => void;
}

export const VOICE_ALARM_EVENT = 'dayrhythm:voice-alarm';

const VALID_MIC = new Set<VoiceMicState>(['granted', 'denied', 'blocked']);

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

  const state: VoiceAlarmState = { v: 1, supported: rec.supported, mic: rec.mic as VoiceMicState };
  if (rec.testMode === false) state.testMode = false;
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
