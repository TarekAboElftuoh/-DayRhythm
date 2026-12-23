import { useSyncExternalStore, type Dispatch, type SetStateAction } from 'react';
import type { PersistedChatMessage } from '../../types/dayrhythm';

/**
 * The reply being typed, for display only. It stays out of the saved chat until the turn ends,
 * so a chunk repaints one bubble instead of saving the history and rendering the app.
 */
let row: PersistedChatMessage | null = null;
let latest = '';
let shown = '';
let framePending = false;
const listeners = new Set<() => void>();

const emit = () => { for (const listener of listeners) listener(); };
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function flush() {
  framePending = false;
  if (shown === latest) return;
  shown = latest;
  emit();
}

function publish(id: string, text: string) {
  if (row?.id !== id) return;
  latest = text;
  if (framePending) return;
  if (typeof requestAnimationFrame !== 'function') { flush(); return; }
  framePending = true;
  requestAnimationFrame(flush);
}

const getRow = () => row;
const getShown = () => shown;

/** Bubble of the live reply; the same object for the whole turn, so chunks never re-render its reader. */
export const useStreamedRow = () => useSyncExternalStore(subscribe, getRow, getRow);
/** Text of the live reply, at most one update per frame. */
export const useStreamedText = () => useSyncExternalStore(subscribe, getShown, getShown);

export interface StreamedReplyArgs {
  id: string;
  mode: PersistedChatMessage['mode'];
  signal: AbortSignal;
  onChangeMessages: Dispatch<SetStateAction<PersistedChatMessage[]>>;
  setStreamingMsgId: (id: string | null) => void;
}

/** One chat turn's reply: shown live, written to the chat exactly once (final text, or what was typed before a stop or error). */
export function openStreamedReply({ id, mode, signal, onChangeMessages, setStreamingMsgId }: StreamedReplyArgs) {
  let draft: PersistedChatMessage | undefined;
  let text = '';
  let written = false;

  const commit = (message: PersistedChatMessage) => {
    if (written) return;
    written = true;
    signal.removeEventListener('abort', keepPartial);
    // The live row is left in the store: clearing it here could paint before this update does.
    onChangeMessages((prev) => [...prev, message]);
  };
  function keepPartial() {
    if (draft && text.trim()) commit({ ...draft, text });
  }
  // Synchronous on purpose: a reset stops the turn and then clears the chat, so nothing may arrive later.
  signal.addEventListener('abort', keepPartial, { once: true });

  return {
    push(delta: string) {
      if (signal.aborted) return;
      text += delta;
      if (draft) { publish(id, text); return; }
      draft = { id, role: 'model', mode, provider: 'cloud', text: '', createdAtIso: new Date().toISOString() };
      row = draft;
      latest = shown = text;
      emit();
      setStreamingMsgId(id);
    },
    started: () => Boolean(draft) || written,
    commit,
    keepPartial,
  };
}
