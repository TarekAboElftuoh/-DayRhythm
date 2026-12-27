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

/** How the overlay was opened: `ask`, `voice` and `today` come from the Gemini widget, `type` from quick add. */
export type QuickMode = 'type' | 'ask' | 'voice' | 'today';

/** QuickOverlayActivity.java calls both hooks by name; quickContract.test.ts keeps the two sides in step. */
interface QuickOverlayWindow extends Window {
  DayRhythmQuick?: DayRhythmQuickBridge;
  __onQuickVoiceResult?: (text: string) => void;
  __onQuickMode?: (mode: string) => void;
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

export function canUseQuickVoice(): boolean {
  return typeof getQuickBridge()?.startVoiceInput === 'function';
}

/** The words come back through `__onQuickVoiceResult`; the host shows its own mic errors. */
export function requestQuickVoice(lang = 'ar-EG'): boolean {
  try {
    const bridge = getQuickBridge();
    if (typeof bridge?.startVoiceInput !== 'function') return false;
    bridge.startVoiceInput(lang);
    return true;
  } catch {
    return false;
  }
}

/** Opens the Gemini tab of the full app, where the API key can be set. */
export function openGeminiInApp(): boolean {
  try {
    const bridge = getQuickBridge();
    if (typeof bridge?.openMainApp !== 'function') return false;
    bridge.openMainApp('chat');
    return true;
  } catch {
    return false;
  }
}

export function bindQuickHost(handlers: { onVoice: (text: string) => void; onMode: (mode: QuickMode) => void }): () => void {
  if (typeof window === 'undefined') return () => {};
  const win = window as QuickOverlayWindow;
  const onVoice = (text: unknown) => {
    if (typeof text === 'string' && text.trim()) handlers.onVoice(text.trim());
  };
  const onMode = (mode: unknown) => {
    if (mode === 'type' || mode === 'ask' || mode === 'voice' || mode === 'today') handlers.onMode(mode);
  };
  win.__onQuickVoiceResult = onVoice;
  win.__onQuickMode = onMode;
  return () => {
    if (win.__onQuickVoiceResult === onVoice) delete win.__onQuickVoiceResult;
    if (win.__onQuickMode === onMode) delete win.__onQuickMode;
  };
}
