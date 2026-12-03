import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const markModelUnavailable = vi.hoisted(() => vi.fn());
vi.mock('../services/gemini/config', () => ({
  getGeminiApiKey: () => 'test-key',
  markModelUnavailable,
  resolveGeminiModelOrder: () => ['model-a', 'model-b'],
  withModelConfig: (body: unknown) => body,
}));

import { localEventEmoji, pickShownEmoji } from './emojiRules';
import { pickEventEmojiWithGemini, refineSavedEmoji, settleEmoji } from '../services/gemini/eventEmoji';

const answer = (emoji: string) => ({ ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: emoji }] } }] }) });
const fail = (status: number) => ({ ok: false, status, json: async () => ({}) });

/** A fetch that answers only when the test says so. */
function slowFetch() {
  let release: (value: unknown) => void = () => undefined;
  const fetchMock = vi.fn(() => new Promise((resolve) => { release = resolve; }));
  vi.stubGlobal('fetch', fetchMock);
  return { fetchMock, release: (value: unknown) => release(value) };
}

beforeEach(() => {
  vi.stubGlobal('navigator', { onLine: true });
  markModelUnavailable.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('local emoji rules', () => {
  it.each([
    ['مواعيد البنك', '🏦'],
    ['درس تجريبي', '📚'],
    ['gym', '🏋️'],
    ['Morning GYM session', '🏋️'],
  ])('%s → %s', (title, emoji) => {
    expect(localEventEmoji(title)).toBe(emoji);
  });

  it('matches whole words only', () => {
    expect(localEventEmoji('مواعيد')).toBe('📌'); // contains «عيد»
    expect(localEventEmoji('تجريبي')).toBe('📌'); // contains «جري»
    expect(localEventEmoji('callback gymnastics')).toBe('📌');
  });

  it('normalizes Arabic letters and strips «و» / the article', () => {
    expect(localEventEmoji('مراجعة الأسنان')).toBe('🩺');
    expect(localEventEmoji('والرياضه')).toBe('🏋️');
    expect(localEventEmoji('زيارة للمستشفي')).toBe('🩺');
    expect(localEventEmoji('إجتماع')).toBe('💼');
  });
});

describe('the emoji on screen', () => {
  it('never keeps an answer that belongs to another title', () => {
    const remote = { key: 'مواعيد البنك', emoji: '💰' };
    expect(pickShownEmoji({ key: 'gym', remote, cached: null })).toBe('🏋️');
    expect(pickShownEmoji({ key: 'مواعيد البنك', remote, cached: null })).toBe('💰');
    expect(pickShownEmoji({ key: '', remote, cached: null })).toBe('');
  });
});

describe('saving before Gemini answers', () => {
  it('updates the saved item when the answer arrives late, sharing the form request', async () => {
    const { fetchMock, release } = slowFetch();
    const fromForm = pickEventEmojiWithGemini('درس عزف');
    const apply = vi.fn();
    const done = refineSavedEmoji('درس عزف', localEventEmoji('درس عزف'), apply);
    expect(apply).not.toHaveBeenCalled();
    release(answer('🎹'));
    await done;
    expect(apply).toHaveBeenCalledWith('🎹');
    expect(await fromForm).toBe('🎹');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('leaves alone an emoji that was not the offline guess, or none at all', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const apply = vi.fn();
    await refineSavedEmoji('gym', '🦄', apply);
    await refineSavedEmoji('gym', '', apply);
    expect(apply).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('events wait at most 1s, then keep what is on screen', async () => {
    vi.useFakeTimers();
    const { release } = slowFetch();
    const settled = settleEmoji('موعد مجهول', '📌', 1000);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await settled).toBe('📌');
    release(answer('🗓️'));
  });
});

describe('blocking a Gemini model', () => {
  it.each([429, 503])('does not block on a passing %i', async (status) => {
    vi.stubGlobal('fetch', vi.fn(async () => fail(status)));
    expect(await pickEventEmojiWithGemini(`busy ${status}`)).toBeNull();
    expect(markModelUnavailable).not.toHaveBeenCalled();
  });

  it('blocks a model that no longer exists', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (url.includes('model-a') ? fail(404) : answer('✅'))));
    expect(await pickEventEmojiWithGemini('gone model')).toBe('✅');
    expect(markModelUnavailable.mock.calls).toEqual([['model-a']]);
  });
});
