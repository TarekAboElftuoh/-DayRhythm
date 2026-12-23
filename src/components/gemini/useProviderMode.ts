import { useSyncExternalStore } from 'react';
import { getAiAccount } from '../../ai/memory/accountScope';
import { getProviderMode, subscribeProviderMode, type AiProviderMode } from '../../ai/providerMode';

/** Tier-0 needs no download, so the assistant always has a local side and starts in Auto. */
export const readAssistantEngine = (account = getAiAccount()): AiProviderMode => getProviderMode(account, true);

export function useProviderMode(): AiProviderMode {
  return useSyncExternalStore(subscribeProviderMode, readAssistantEngine, readAssistantEngine);
}
