import { describe, expect, it, vi } from 'vitest';
import { routeProviderTurn } from './providerRouter';

const defaultTurn = () => ({
  mode: 'auto' as const,
  lane: 'chat' as const,
  online: true,
  context: { query: 'مهمة', epoch: 3 },
  signal: new AbortController().signal,
  tierZero: vi.fn<() => string | undefined>(),
  cloud: vi.fn(async () => 'cloud'),
  allowLocalAnswer: true,
  firstTextTimeoutMs: 20,
});

describe('AI provider routing', () => {
  it.each(['local', 'cloud', 'auto'] as const)('runs Tier-0 once even when %s is offline', async (mode) => {
    const turn = { ...defaultTurn(), mode, online: false };
    turn.tierZero.mockReturnValue('water');
    expect(await routeProviderTurn(turn)).toEqual({ provider: 'tier0', value: 'water' });
    expect(turn.tierZero).toHaveBeenCalledTimes(1);
    expect(turn.cloud).not.toHaveBeenCalled();
  });

  it('never sends Local Only chat, maps or search to Gemini', async () => {
    const turn = { ...defaultTurn(), mode: 'local' as const };
    expect(await routeProviderTurn(turn)).toEqual({ unavailable: 'pack' });
    expect(await routeProviderTurn({ ...turn, lane: 'maps' })).toEqual({ unavailable: 'internet' });
    expect(await routeProviderTurn({ ...turn, lane: 'search' })).toEqual({ unavailable: 'internet' });
    expect(turn.cloud).not.toHaveBeenCalled();
  });

  it('runs an instant command before a guessed Maps or Search lane', async () => {
    const turn = { ...defaultTurn(), lane: 'search' as const };
    turn.tierZero.mockReturnValue('shortcut');
    expect(await routeProviderTurn(turn)).toEqual({ provider: 'tier0', value: 'shortcut' });
    expect(turn.cloud).not.toHaveBeenCalled();
  });

  it('escalates an Auto search turn to Gemini when nothing local matches', async () => {
    const turn = { ...defaultTurn(), lane: 'search' as const };
    expect(await routeProviderTurn(turn)).toEqual({ provider: 'cloud', value: 'cloud' });
  });

  it('offers a switch in Cloud Only when offline and a local provider exists', async () => {
    const turn = { ...defaultTurn(), mode: 'cloud' as const, online: false, local: { answer: vi.fn(async () => 'local') } };
    expect(await routeProviderTurn(turn)).toEqual({ unavailable: 'switch-local' });
    expect(turn.local.answer).not.toHaveBeenCalled();
    expect(turn.cloud).not.toHaveBeenCalled();
  });

  it('takes the confident local classification first in Auto', async () => {
    const turn = { ...defaultTurn(), local: { classify: vi.fn(async () => 'local intent') } };
    expect(await routeProviderTurn(turn)).toEqual({ provider: 'local', value: 'local intent' });
    expect(turn.local.classify).toHaveBeenCalledWith(turn.context, turn.signal);
    expect(turn.cloud).not.toHaveBeenCalled();
  });

  it.each([429, 500, 503])('passes the same context to the local fallback after HTTP %d', async (status) => {
    const turn = { ...defaultTurn(), local: { answer: vi.fn(async () => 'local') } };
    turn.cloud.mockRejectedValue(Object.assign(new Error('cloud failed'), { status }));
    expect(await routeProviderTurn(turn)).toEqual({ provider: 'local', value: 'local' });
    expect(turn.local.answer).toHaveBeenCalledExactlyOnceWith(turn.context, turn.signal);
  });

  it('aborts a slow cloud stream before local fallback', async () => {
    vi.useFakeTimers();
    try {
      const cloud = vi.fn((_context, signal: AbortSignal) => new Promise<string>((_, reject) =>
        signal.addEventListener('abort', () => reject(signal.reason), { once: true })));
      const turn = { ...defaultTurn(), cloud, local: { answer: vi.fn(async () => 'local') } };
      const pending = routeProviderTurn(turn);
      await vi.advanceTimersByTimeAsync(21);
      expect(await pending).toEqual({ provider: 'local', value: 'local' });
      expect(cloud.mock.calls[0][1].aborted).toBe(true);
    } finally { vi.useRealTimers(); }
  });

  it('never falls back after displaying text', async () => {
    const error = Object.assign(new Error('overloaded'), { status: 503 });
    const turn = {
      ...defaultTurn(), local: { answer: vi.fn(async () => 'local') },
      cloud: async (_context: unknown, _signal: AbortSignal, started: () => void) => { started(); throw error; },
    };
    await expect(routeProviderTurn(turn)).rejects.toBe(error);
    expect(turn.local.answer).not.toHaveBeenCalled();
  });

  it('blocks a knowledge-heavy local answer and discards an older epoch result', async () => {
    const local = { answer: vi.fn(async () => 'local') };
    expect(await routeProviderTurn({ ...defaultTurn(), online: false, allowLocalAnswer: false, local }))
      .toEqual({ unavailable: 'internet' });
    expect(local.answer).not.toHaveBeenCalled();

    const controller = new AbortController();
    const unrelated = routeProviderTurn({ ...defaultTurn(), signal: controller.signal });
    controller.abort();
    await expect(unrelated).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('online fallback with nothing local to say', () => {
  it('reports the cloud error instead of "no internet"', async () => {
    const error = Object.assign(new Error('overloaded'), { status: 503 });
    const turn = { ...defaultTurn(), local: { answer: vi.fn(async () => undefined) } };
    turn.cloud.mockRejectedValue(error);
    await expect(routeProviderTurn(turn)).rejects.toBe(error);
  });
});
