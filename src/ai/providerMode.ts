import { AI_MODE_PREFIX, getAiAccount, isAiAccount, subscribeAiAccount, type AiAccountScope } from './memory/accountScope';

export type AiProviderMode = 'local' | 'cloud' | 'auto';
export type AiMessageProvider = 'tier0' | 'local' | 'cloud';

const listeners = new Set<() => void>();

/** Before sign-in is restored, the last account's choice still counts, so Local Only holds from the first second. */
function modeKey(account: AiAccountScope): string {
  const uid = account.uid || (account.epoch === 0 && localStorage.getItem('dayrhythm_active_uid_v1')) || 'guest';
  return AI_MODE_PREFIX + uid;
}

export function getProviderMode(account = getAiAccount(), packReady = false): AiProviderMode {
  if (isAiAccount(account)) {
    try {
      const mode = localStorage.getItem(modeKey(account));
      if (mode === 'local' || mode === 'auto' || mode === 'cloud') return mode;
    } catch { /* optional preference */ }
  }
  return packReady ? 'auto' : 'cloud';
}

export function setProviderMode(mode: AiProviderMode, account: AiAccountScope = getAiAccount()): boolean {
  if (!isAiAccount(account)) return false;
  try {
    localStorage.setItem(modeKey(account), mode);
  } catch { return false; }
  listeners.forEach((listener) => listener());
  return true;
}

export function subscribeProviderMode(listener: () => void): () => void {
  listeners.add(listener);
  const stopAccount = subscribeAiAccount(listener);
  return () => { listeners.delete(listener); stopAccount(); };
}
