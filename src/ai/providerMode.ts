import { AI_MODE_PREFIX, getAiAccount, isAiAccount, type AiAccountScope } from './memory/accountScope';

export type AiProviderMode = 'local' | 'cloud' | 'auto';
export type AiMessageProvider = 'tier0' | 'local' | 'cloud';

export function getProviderMode(account = getAiAccount(), packReady = false): AiProviderMode {
  if (account.uid && isAiAccount(account)) {
    try {
      const mode = localStorage.getItem(AI_MODE_PREFIX + account.uid);
      if (mode === 'local' || mode === 'auto' || mode === 'cloud') return mode;
    } catch { /* optional preference */ }
  }
  return packReady ? 'auto' : 'cloud';
}

export function setProviderMode(mode: AiProviderMode, account: AiAccountScope = getAiAccount()): boolean {
  if (!account.uid || !isAiAccount(account)) return false;
  try {
    localStorage.setItem(AI_MODE_PREFIX + account.uid, mode);
    return true;
  } catch { return false; }
}
