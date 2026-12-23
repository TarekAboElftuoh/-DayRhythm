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
    classify?: (context: C, signal: AbortSignal) => Promise<T | undefined>;
    answer?: (context: C, signal: AbortSignal) => Promise<T | undefined>;
  };
  allowLocalAnswer: boolean;
  firstTextTimeoutMs?: number;
}

function rateLimited(error: unknown): boolean {
  return (error as { status?: unknown } | null)?.status === 429 ||
    (error instanceof Error && /\b(?:429|RESOURCE_EXHAUSTED)\b/.test(error.message));
}

function fallbackError(error: unknown): boolean {
  const status = (error as { status?: unknown } | null)?.status;
  const message = error instanceof Error ? error.message : '';
  return (typeof status === 'number' && (status === 429 || status >= 500 && status <= 599)) ||
    /\b(?:429|5\d\d|RESOURCE_EXHAUSTED|UNAVAILABLE)\b/.test(message) || error instanceof TypeError;
}

export async function routeProviderTurn<T, C>(turn: ProviderTurn<T, C>): Promise<ProviderTurnResult<T>> {
  const { mode, lane, online, context, signal, local } = turn;
  signal.throwIfAborted();
  // A broken or missing engine falls through instead of failing the turn. Aborts still stop it.
  const quietly = async (run: (context: C, signal: AbortSignal) => Promise<T | undefined>) => {
    try {
      return await run(context, signal);
    } catch {
      signal.throwIfAborted();
      return undefined;
    }
  };
  // Tier-0 comes before the lane: a learned shortcut or instant command wins over a guessed lane.
  const immediate = turn.tierZero();
  if (immediate !== undefined) return { provider: 'tier0', value: immediate };
  if (lane !== 'chat') {
    if (!online || mode === 'local') return { unavailable: 'internet' };
    const value = await turn.cloud(context, signal, () => undefined);
    signal.throwIfAborted();
    return { provider: 'cloud', value };
  }

  const localAnswer = async (): Promise<ProviderTurnResult<T>> => {
    // Pack 1 alone can classify but not answer: the missing piece is still a pack.
    if (!local?.answer) return { unavailable: 'pack' };
    if (!turn.allowLocalAnswer) return { unavailable: 'internet' };
    const value = await quietly(local.answer);
    signal.throwIfAborted();
    return value === undefined ? { unavailable: 'internet' } : { provider: 'local', value };
  };

  if (mode !== 'cloud') {
    const value = local?.classify ? await quietly(local.classify) : undefined;
    signal.throwIfAborted();
    if (value !== undefined) return { provider: 'local', value };
    if (mode === 'local' || (!online && local)) return localAnswer();
  }
  if (!online) return { unavailable: mode === 'cloud' && local ? 'switch-local' : 'internet' };

  const cloudController = new AbortController();
  const cloudSignal = AbortSignal.any([signal, cloudController.signal]);
  let textStarted = false;
  let slow = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const canFallback = mode === 'auto' && turn.allowLocalAnswer && Boolean(local?.answer);
  try {
    const cloudRequest = turn.cloud(context, cloudSignal, () => {
      textStarted = true;
      clearTimeout(timer);
    });
    const value = canFallback && !textStarted
      ? await Promise.race([cloudRequest, new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          slow = true;
          cloudController.abort();
          reject(cloudSignal.reason);
        }, turn.firstTextTimeoutMs ?? 8000);
      })])
      : await cloudRequest;
    signal.throwIfAborted();
    return { provider: 'cloud', value };
  } catch (error) {
    signal.throwIfAborted();
    if (!textStarted && (slow || fallbackError(error))) {
      if (canFallback) {
        const fallback = await localAnswer();
        if (!('unavailable' in fallback)) return fallback;
        // Online with nothing local to say: report the cloud failure, not "no internet".
        throw slow ? Object.assign(new Error('تعذر الرد من المساعد.'), { status: 503 }) : error;
      }
      if (mode === 'cloud' && local && rateLimited(error)) return { unavailable: 'switch-local' };
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
