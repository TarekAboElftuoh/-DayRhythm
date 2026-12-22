import type { MemoryItem } from '../../types/dayrhythm';
import { subscribeAiMemories } from '../memoryStore';
import type { AiAccountScope } from './accountScope';
import { subscribeAliases } from './aliasStore';
import { subscribeRollingContext } from './rollingContext';
import { subscribeStyle } from './styleStore';

export function startAccountMemorySync(account: AiAccountScope, cachedLegacy: MemoryItem[] = []): () => void {
  const stops = [
    subscribeAiMemories(account, cachedLegacy),
    subscribeAliases(account),
    subscribeStyle(account),
    subscribeRollingContext(account),
  ];
  return () => stops.forEach((stop) => stop());
}
