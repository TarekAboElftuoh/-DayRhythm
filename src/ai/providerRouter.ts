import type { AiMessageProvider, AiProviderMode } from './providerMode';

export interface ProviderResult<T> {
  provider: AiMessageProvider;
  value: T;
}

export type ProviderUnavailable = 'internet' | 'pack' | 'switch-local';
export type ProviderTurnResult<T> = ProviderResult<T> | { unavailable: ProviderUnavailable };

interface ProviderTurn<T, C> {
  mode: AiProviderMode;
  lane: 'chat' | 'maps' | 'search';
  online: boolean;
  context: C;
  signal: AbortSignal;
  tierZero: () => T | undefined;
  cloud: (context: C, signal: AbortSignal, textStarted: () => void) => Promise<T>;
  local?: {
    answer?: (signal: AbortSignal) => Promise<T | undefined>;
  };
}

function rateLimited(error: unknown): boolean {
  return (error as { status?: unknown } | null)?.status === 429 ||
    (error instanceof Error && /\b(?:429|RESOURCE_EXHAUSTED)\b/.test(error.message));
}

export async function routeProviderTurn<T, C>(turn: ProviderTurn<T, C>): Promise<ProviderTurnResult<T>> {
  const { mode, lane, online, context, signal, local } = turn;
  signal.throwIfAborted();
  // Tier-0 comes before the lane: a learned shortcut or instant command wins over a guessed lane.
  const immediate = turn.tierZero();
  if (immediate !== undefined) return { provider: 'tier0', value: immediate };
  if (lane !== 'chat') {
    if (!online || mode === 'local') return { unavailable: 'internet' };
    const value = await turn.cloud(context, signal, () => undefined);
    signal.throwIfAborted();
    return { provider: 'cloud', value };
  }

  if (mode !== 'cloud') {
    if (local?.answer) {
      const value = await local.answer(signal).catch(() => undefined);
      signal.throwIfAborted();
      if (value !== undefined) return { provider: 'local', value };
    }
    if (mode === 'local') return { unavailable: local ? 'internet' : 'pack' };
  }
  if (!online) return { unavailable: mode === 'cloud' && local ? 'switch-local' : 'internet' };

  let textStarted = false;
  try {
    const value = await turn.cloud(context, signal, () => { textStarted = true; });
    signal.throwIfAborted();
    return { provider: 'cloud', value };
  } catch (error) {
    signal.throwIfAborted();
    if (!textStarted && mode === 'cloud' && local && rateLimited(error)) return { unavailable: 'switch-local' };
    throw error;
  }
}
