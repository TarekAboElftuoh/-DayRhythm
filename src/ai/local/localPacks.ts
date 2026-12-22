/** Which local engines are usable right now, from the native `caps` answer. Read synchronously per turn. */
import { getBridgeWindow } from '../../services/nativeBridgeTypes';
import { getAiCaps } from '../native/aiBridge';
import { AI_EVENTS, type AiCaps, type AiPackStatus } from '../native/aiBridgeTypes';

export interface ReadyPacks {
  /** Installed Pack 1 version; it keys the seed vector cache. */
  router?: string;
  llm: boolean;
}

let caps: AiCaps | undefined;
let pending: Promise<void> | undefined;
let listening = false;

export function refreshLocalPacks(): Promise<void> {
  const win = getBridgeWindow();
  if (win && !listening) {
    listening = true;
    // Download, delete or a failed check changes what is usable; progress ticks do not.
    win.addEventListener(AI_EVENTS.packProgress, (event) => {
      const state = (event as CustomEvent<AiPackStatus | undefined>).detail?.state;
      if (state !== 'ready' && state !== 'absent' && state !== 'corrupt' && state !== 'error') return;
      const known = caps?.packs.find((p) => p.packId === (event as CustomEvent<AiPackStatus>).detail.packId);
      if (known?.state !== state) void refreshLocalPacks();
    });
  }
  return (pending ??= getAiCaps().then((result) => {
    caps = result.ok ? result.data : undefined;
    pending = undefined;
  }));
}

export function readyPacks(): ReadyPacks {
  const ready = (packId: string) => caps?.packs?.find((pack) => pack.packId === packId && pack.state === 'ready');
  return {
    router: caps?.engines?.embed ? ready('router-e5')?.version : undefined,
    llm: Boolean(caps?.engines?.llm && ready('llm-lfm')),
  };
}
