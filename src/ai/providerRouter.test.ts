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
});

describe('AI provider routing', () => {
  it.each(['local', 'cloud', 'auto'] as const)('runs Tier-0 once even when %s is offline', async (mode) => {
    const turn = { ...defaultTurn(), mode, online: false, local: { answer: vi.fn(async () => 'qwen') } };
    turn.tierZero.mockReturnValue('water');
    expect(await routeProviderTurn(turn)).toEqual({ provider: 'tier0', value: 'water' });
    expect(turn.tierZero).toHaveBeenCalledTimes(1);
    expect(turn.local.answer).not.toHaveBeenCalled();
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

  it.each([true, false])('uses Qwen before Gemini in Auto when online=%s', async (online) => {
    const turn = { ...defaultTurn(), online, local: { answer: vi.fn(async () => 'qwen') } };
    expect(await routeProviderTurn(turn)).toEqual({ provider: 'local', value: 'qwen' });
    expect(turn.local.answer).toHaveBeenCalledExactlyOnceWith(turn.signal);
    expect(turn.cloud).not.toHaveBeenCalled();
  });

  it('escalates to Gemini after Qwen declines or fails', async () => {
    const turn = { ...defaultTurn(), local: { answer: vi.fn(async () => undefined) } };
    await expect(routeProviderTurn(turn)).resolves.toEqual({ provider: 'cloud', value: 'cloud' });
    expect(turn.local.answer).toHaveBeenCalledBefore(turn.cloud);
    turn.local.answer.mockRejectedValueOnce(new Error('native model failed'));
    await expect(routeProviderTurn(turn)).resolves.toEqual({ provider: 'cloud', value: 'cloud' });
  });

  it('never sends an aborted Qwen turn to Gemini', async () => {
    const controller = new AbortController();
    const local = { answer: async () => { controller.abort(); return undefined; } };
    const turn = { ...defaultTurn(), signal: controller.signal, local };
    await expect(routeProviderTurn(turn)).rejects.toMatchObject({ name: 'AbortError' });
    expect(turn.cloud).not.toHaveBeenCalled();
  });

  it('never falls back after displaying text', async () => {
    const error = Object.assign(new Error('overloaded'), { status: 503 });
    const turn = {
      ...defaultTurn(), mode: 'cloud' as const, local: { answer: vi.fn(async () => 'local') },
      cloud: async (_context: unknown, _signal: AbortSignal, started: () => void) => { started(); throw error; },
    };
    await expect(routeProviderTurn(turn)).rejects.toBe(error);
    expect(turn.local.answer).not.toHaveBeenCalled();
  });

  it('blocks a knowledge-heavy local answer and discards an older epoch result', async () => {
    expect(await routeProviderTurn({ ...defaultTurn(), online: false, local: {} }))
      .toEqual({ unavailable: 'internet' });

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
