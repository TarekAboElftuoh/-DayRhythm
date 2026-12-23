/** Pack 4 dictation over the native bridge. The text comes back on `dayrhythm:voice-result`, like the native recognizer. */
import { getBridgeWindow } from '../../services/nativeBridgeTypes';
import { getAiAccount } from '../memory/accountScope';
import { aiSend, getAiCaps } from '../native/aiBridge';
import { AI_EVENTS, type AiCaps, type AiPackStatus } from '../native/aiBridgeTypes';

export const STT_PACK_ID = 'stt-egyptian';
export const STT_MAX_MS = 30_000;
/** How long a stopped or dropped session may still receive its text. */
export const STT_RESULT_WAIT_MS = 15_000;

export interface SttSession {
  /** Ends recording and keeps the text. */
  stop(): void;
  /** Ends recording and drops the text. */
  abort(): void;
}

export interface SttCallbacks {
  /** The mic is no longer recording. */
  onStopped(): void;
  /** The session is over: text or error arrived, it was dropped, or nothing came. */
  onDone(): void;
}

let ready = false;
let listening = false;
let dropping = false;
let dropTimer: ReturnType<typeof setTimeout> | undefined;

const isReady = (caps: AiCaps) =>
  Boolean(caps.engines?.stt && caps.packs?.some((pack) => pack.packId === STT_PACK_ID && pack.state === 'ready'));

export async function warmStt(): Promise<void> {
  const win = getBridgeWindow();
  if (win && !listening) {
    listening = true;
    win.addEventListener(AI_EVENTS.packProgress, (event) => {
      const detail = (event as CustomEvent<AiPackStatus | undefined>).detail;
      if (detail?.packId !== STT_PACK_ID) return;
      if (detail.state === 'ready') void warmStt();
      else ready = false;
    });
  }
  const result = await getAiCaps();
  ready = result.ok && isReady(result.data);
}

/** Synchronous, so a mic tap never waits: unknown means "not ready". */
export const localSttReady = (): boolean => ready;

/** A new mic request must not be swallowed by an older dropped session. */
export function clearSttGuard(): void {
  clearTimeout(dropTimer);
  dropping = false;
}

/** `voice-result` has no request id, so swallow the one late answer of a dropped session. */
function dropNextResult(): void {
  clearSttGuard();
  dropping = true;
  dropTimer = setTimeout(clearSttGuard, STT_RESULT_WAIT_MS);
}

/**
 * Listeners on `window` run in the order they were added, capture or not, so this
 * must be installed before the chat adds its `voice-result` listener.
 */
export function installSttGuard(): () => void {
  const win = getBridgeWindow();
  if (!win) return () => undefined;
  const swallow = (event: Event) => {
    if (!dropping) return;
    event.stopImmediatePropagation();
    clearSttGuard();
  };
  win.addEventListener(AI_EVENTS.voiceResult, swallow);
  return () => win.removeEventListener(AI_EVENTS.voiceResult, swallow);
}

export function startLocalStt(lang: string, callbacks: SttCallbacks): SttSession | undefined {
  const win = getBridgeWindow();
  if (!win) return undefined;
  clearSttGuard();
  const account = getAiAccount();
  const uid = account.uid;
  if (!aiSend('stt.start', { lang, packId: STT_PACK_ID }, { uid })) return undefined;

  const doc = typeof document === 'undefined' ? undefined : document;
  let recording = true;
  let done = false;
  let resultTimer: ReturnType<typeof setTimeout> | undefined;

  const finish = () => {
    if (done) return;
    done = true;
    recording = false;
    clearTimeout(maxTimer);
    clearTimeout(resultTimer);
    win.removeEventListener(AI_EVENTS.voiceResult, finish);
    doc?.removeEventListener('visibilitychange', onHidden);
    account.signal.removeEventListener('abort', abort);
    callbacks.onDone();
  };
  const sendStop = () => {
    recording = false;
    aiSend('stt.stop', { lang, packId: STT_PACK_ID }, { uid });
  };
  const stop = () => {
    if (done || !recording) return;
    clearTimeout(maxTimer);
    sendStop();
    callbacks.onStopped();
    resultTimer = setTimeout(finish, STT_RESULT_WAIT_MS);
  };
  const abort = () => {
    if (done) return;
    if (recording) sendStop();
    dropNextResult();
    finish();
  };
  const onHidden = () => {
    if (doc?.visibilityState === 'hidden') stop();
  };

  const maxTimer = setTimeout(stop, STT_MAX_MS);
  win.addEventListener(AI_EVENTS.voiceResult, finish);
  doc?.addEventListener('visibilitychange', onHidden);
  account.signal.addEventListener('abort', abort);
  return { stop, abort };
}
