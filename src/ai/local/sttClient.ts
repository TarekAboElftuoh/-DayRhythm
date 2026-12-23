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
  /** The session is over. `answered` means text or an error arrived, so the chat owns the note. */
  onDone(answered: boolean): void;
}

let ready = false;
let listening = false;
let dropping = false;
let dropTimer: ReturnType<typeof setTimeout> | undefined;
const guarded = new WeakSet<Window>();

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

/**
 * `voice-result` has no request id. While a dropped session may still answer, no
 * new mic request may start, or that text could be taken for the new one.
 */
export const sttDropPending = (): boolean => dropping;

function endDrop(): void {
  clearTimeout(dropTimer);
  dropping = false;
}

function dropNextResult(): void {
  endDrop();
  dropping = true;
  dropTimer = setTimeout(endDrop, STT_RESULT_WAIT_MS);
}

/**
 * Listeners on `window` run in the order they were added, capture or not, so this
 * must be installed before the chat adds its `voice-result` listener. It stays for
 * the life of the window: a late answer can land while the chat is closed.
 */
export function installSttGuard(): void {
  const win = getBridgeWindow();
  if (!win || guarded.has(win)) return;
  guarded.add(win);
  win.addEventListener(AI_EVENTS.voiceResult, (event) => {
    if (!dropping) return;
    event.stopImmediatePropagation();
    endDrop();
  });
}

export function startLocalStt(lang: string, callbacks: SttCallbacks): SttSession | undefined {
  const win = getBridgeWindow();
  if (!win || dropping) return undefined;
  const account = getAiAccount();
  const uid = account.uid;
  if (!aiSend('stt.start', { lang, packId: STT_PACK_ID }, { uid })) return undefined;

  const doc = typeof document === 'undefined' ? undefined : document;
  let recording = true;
  let done = false;
  let resultTimer: ReturnType<typeof setTimeout> | undefined;

  const finish = (answered: boolean) => {
    if (done) return;
    done = true;
    recording = false;
    clearTimeout(maxTimer);
    clearTimeout(resultTimer);
    win.removeEventListener(AI_EVENTS.voiceResult, onResult);
    doc?.removeEventListener('visibilitychange', onHidden);
    account.signal.removeEventListener('abort', abort);
    callbacks.onDone(answered);
  };
  const onResult = () => finish(true);
  const sendStop = () => {
    recording = false;
    aiSend('stt.stop', { lang, packId: STT_PACK_ID }, { uid });
  };
  const stop = () => {
    if (done || !recording) return;
    clearTimeout(maxTimer);
    sendStop();
    callbacks.onStopped();
    resultTimer = setTimeout(() => finish(false), STT_RESULT_WAIT_MS);
  };
  const abort = () => {
    if (done) return;
    if (recording) sendStop();
    dropNextResult();
    finish(false);
  };
  const onHidden = () => {
    if (doc?.visibilityState === 'hidden') stop();
  };

  const maxTimer = setTimeout(stop, STT_MAX_MS);
  win.addEventListener(AI_EVENTS.voiceResult, onResult);
  doc?.addEventListener('visibilitychange', onHidden);
  account.signal.addEventListener('abort', abort);
  return { stop, abort };
}
