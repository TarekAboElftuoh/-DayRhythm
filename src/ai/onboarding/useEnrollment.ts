/**
 * Voice enrollment for one signed-in account. Lives in memory only: the web page never
 * sees audio or embeddings, and an account switch wipes it.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { getBridgeWindow } from '../../services/nativeBridgeTypes';
import { getAiAccount, isAiAccount, type AiAccountScope } from '../memory/accountScope';
import { aiSend } from '../native/aiBridge';
import { AI_EVENTS, type AiVoiceprintStatus } from '../native/aiBridgeTypes';
import { ENROLL_PHRASES } from './enrollmentScript';

export const SAMPLE_TIMEOUT_MS = 20_000;

export interface EnrollmentState {
  phase: 'idle' | 'recording' | 'done';
  /** The phrase to say next; it stays put after a bad sample. */
  sampleIdx: number;
  error?: string;
}

const START: EnrollmentState = { phase: 'idle', sampleIdx: 0 };

export function createEnrollment(account: AiAccountScope = getAiAccount()) {
  const win = getBridgeWindow();
  const uid = account.uid;
  let state = START;
  let sent = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const subscribers = new Set<() => void>();
  const set = (next: EnrollmentState) => {
    state = next;
    subscribers.forEach((subscriber) => subscriber());
  };

  const onStatus = (event: Event) => {
    const detail = (event as CustomEvent<AiVoiceprintStatus | undefined>).detail;
    if (!detail || detail.uid !== uid || state.phase !== 'recording' || !isAiAccount(account)) return;
    if (detail.error) {
      clearTimeout(timer);
      set({ phase: 'idle', sampleIdx: state.sampleIdx, error: detail.error });
    } else if (detail.enrolledCount > state.sampleIdx) {
      clearTimeout(timer);
      const next = state.sampleIdx + 1;
      set({ phase: next >= ENROLL_PHRASES.length ? 'done' : 'idle', sampleIdx: next });
    }
  };

  /** Drops a half-done enrollment. A finished one stays; `vp.clear` is a separate, explicit action. */
  const cancel = () => {
    clearTimeout(timer);
    if (sent && state.phase !== 'done') aiSend('vp.cancel', {}, { uid });
    sent = false;
    if (state.phase !== 'done') set(START);
  };

  const onSwitch = () => {
    cancel();
    set(START);
  };

  const record = () => {
    if (!uid || !isAiAccount(account) || state.phase !== 'idle') return;
    if (!aiSend('vp.enroll', { sampleIdx: state.sampleIdx }, { uid })) {
      set({ ...state, error: 'مش قادر أوصل للمايك' });
      return;
    }
    sent = true;
    set({ phase: 'recording', sampleIdx: state.sampleIdx });
    timer = setTimeout(() => set({ phase: 'idle', sampleIdx: state.sampleIdx, error: 'مفيش رد من المايك، جرّب تاني' }), SAMPLE_TIMEOUT_MS);
  };

  /** Returns the teardown, so React can attach and detach the listeners safely. */
  const attach = () => {
    win?.addEventListener(AI_EVENTS.voiceprintStatus, onStatus);
    account.signal.addEventListener('abort', onSwitch);
    return () => {
      cancel();
      win?.removeEventListener(AI_EVENTS.voiceprintStatus, onStatus);
      account.signal.removeEventListener('abort', onSwitch);
    };
  };

  return {
    account,
    record,
    cancel,
    attach,
    getState: () => state,
    subscribe(subscriber: () => void) {
      subscribers.add(subscriber);
      return () => { subscribers.delete(subscriber); };
    },
  };
}

/** Mount per account (key the caller by uid). Unmounting cancels a half-done enrollment. */
export function useEnrollment() {
  const [enrollment] = useState(() => createEnrollment());
  const state = useSyncExternalStore(enrollment.subscribe, enrollment.getState, enrollment.getState);
  useEffect(() => enrollment.attach(), [enrollment]);
  return { ...state, record: enrollment.record, cancel: enrollment.cancel };
}
