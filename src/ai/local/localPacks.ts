/** Which local engines are usable right now, from the native `caps` answer. Read synchronously per turn. */
import { getBridgeWindow } from '../../services/nativeBridgeTypes';
import { getAiCaps } from '../native/aiBridge';
import { AI_EVENTS, type AiCaps, type AiPackStatus } from '../native/aiBridgeTypes';
import { LOCAL_MODEL } from './localProvider';

let caps: AiCaps | undefined;
let pending: Promise<void> | undefined;
let listening = false;
const listeners = new Set<() => void>();

export function subscribeLocalPacks(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function refreshLocalPacks(): Promise<void> {
  const win = getBridgeWindow();
  if (win && !listening) {
    listening = true;
    // Download, delete or a failed check changes what is usable; progress ticks do not.
    win.addEventListener(AI_EVENTS.packProgress, (event) => {
      const pack = (event as CustomEvent<AiPackStatus | undefined>).detail;
      if (pack?.packId !== LOCAL_MODEL) return;
      const { state } = pack;
      if (state !== 'ready' && state !== 'absent' && state !== 'corrupt' && state !== 'error') return;
      if (pending) void pending.then(refreshLocalPacks);
      else void refreshLocalPacks();
    });
  }
  return (pending ??= getAiCaps().then((result) => {
    caps = result.ok ? result.data : undefined;
    pending = undefined;
    listeners.forEach((listener) => listener());
  }));
}

export function isLocalPackReady(): boolean {
  return Boolean(caps?.engines?.llm && caps.packs?.some((pack) => pack.packId === LOCAL_MODEL && pack.state === 'ready'));
}

/** The Android engine only returns JSON objects, so free chat there needs the reply envelope. */
export const needsReplyEnvelope = (): boolean => caps?.platform === 'android';
