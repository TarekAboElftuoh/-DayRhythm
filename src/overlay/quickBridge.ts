import type { WidgetSnapshotV1 } from '../app/widgetSnapshotBuilder';
import type { NativeHapticKind } from '../services/nativeBridgeTypes';

export interface DayRhythmQuickBridge {
  getSnapshotJson?: () => string;
  getQuickOverlayPayload?: () => string;
  enqueueAction?: (actionJson: string) => boolean | void;
  addTask?: (title: string) => boolean | void;
  startVoiceInput?: (lang: string) => void;
  dismiss?: () => void;
  openMainApp?: (route?: string) => void;
  triggerHaptic?: (kind: NativeHapticKind) => void;
}

interface QuickOverlayWindow extends Window {
  DayRhythmQuick?: DayRhythmQuickBridge;
  __onQuickVoiceResult?: (text: string) => void;
}

const MAX_QUICK_TASK_LEN = 200;

export function getQuickBridge(): DayRhythmQuickBridge | undefined {
  if (typeof window === 'undefined') return undefined;
  const win = window as QuickOverlayWindow;
  const raw = win.DayRhythmQuick;
  return raw && typeof raw === 'object' ? raw : undefined;
}

export function readQuickSnapshot(): WidgetSnapshotV1 | null {
  try {
    const raw = getQuickBridge()?.getSnapshotJson?.();
    if (!raw || typeof raw !== 'string') return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    if (Reflect.get(parsed, 'v') !== 1) return null;
    return parsed as WidgetSnapshotV1;
  } catch {
    return null;
  }
}

export function submitQuickTask(rawTitle: string, nowMs = Date.now()): { ok: boolean; actionId: string } {
  const title = rawTitle.trim();
  if (title.length < 1 || title.length > MAX_QUICK_TASK_LEN) return { ok: false, actionId: '' };
  const actionId = `q_${nowMs.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const bridge = getQuickBridge();
  if (!bridge) return { ok: false, actionId };
  try {
    if (typeof bridge.enqueueAction === 'function') {
      const payload = JSON.stringify({ actionId, kind: 'add_task', title, timestampMs: nowMs });
      const res = bridge.enqueueAction(payload);
      return { ok: res !== false, actionId };
    }
    if (typeof bridge.addTask === 'function') {
      const res = bridge.addTask(title);
      return { ok: res !== false, actionId };
    }
  } catch {
    return { ok: false, actionId };
  }
  return { ok: false, actionId };
}

export function requestQuickVoice(lang = 'ar-EG'): boolean {
  try {
    const bridge = getQuickBridge();
    if (typeof bridge?.startVoiceInput === 'function') {
      bridge.startVoiceInput(lang);
      return true;
    }
  } catch {
    // ignore native voice bridge error
  }
  return false;
}

export function triggerQuickHaptic(kind: NativeHapticKind): void {
  try {
    getQuickBridge()?.triggerHaptic?.(kind);
  } catch {
    // ignore
  }
}

export function dismissQuickOverlay(): void {
  try {
    getQuickBridge()?.dismiss?.();
  } catch {
    // ignore
  }
}

export function bindQuickVoiceListener(onTranscript: (text: string) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const win = window as QuickOverlayWindow;
  const onEvent = (ev: Event) => {
    const text = (ev as CustomEvent<{ text?: string }>).detail?.text;
    if (typeof text === 'string' && text.trim()) onTranscript(text.trim());
  };
  win.__onQuickVoiceResult = (text: string) => {
    if (typeof text === 'string' && text.trim()) onTranscript(text.trim());
  };
  window.addEventListener('dayrhythm:quick-voice', onEvent);
  return () => {
    delete win.__onQuickVoiceResult;
    window.removeEventListener('dayrhythm:quick-voice', onEvent);
  };
}
