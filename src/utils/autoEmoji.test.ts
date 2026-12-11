import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const markModelUnavailable = vi.hoisted(() => vi.fn());
vi.mock('../services/gemini/config', () => ({
  getGeminiApiKey: () => 'test-key',
  markModelUnavailable,
  resolveGeminiModelOrder: () => ['model-a', 'model-b'],
  withModelConfig: (body: unknown) => body,
}));

import { localEventEmoji, pickShownEmoji } from './emojiRules';
import { FLUENT_3D_KEYS } from './fluentEmojiKeys';
import { coerceToBundled, emojiKeyFor } from './fluentEmojiResolver';
import { pickEventEmojiWithGemini, refineSavedEmoji, settleEmoji } from '../services/gemini/eventEmoji';

const answer = (emoji: string) => ({ ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: emoji }] } }] }) });
const fail = (status: number) => ({ ok: false, status, json: async () => ({}) });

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

describe('local emoji rules (bundled-set guard)', () => {
  it.each([
    ['مواعيد البنك', '💼'],
    ['درس تجريبي', '📚'],
    ['gym', '🏋️'],
    ['Morning GYM session', '🏋️'],
  ])('%s → %s', (title, emoji) => {
    const out = localEventEmoji(title);
    expect(out).toBe(emoji);
    expect(FLUENT_3D_KEYS.has(emojiKeyFor(out)!)).toBe(true);
  });

  it('matches whole words only and falls back to bundled pin', () => {
    expect(localEventEmoji('مواعيد')).toBe('📍');
    expect(localEventEmoji('تجريبي')).toBe('📍');
    expect(localEventEmoji('callback gymnastics')).toBe('📍');
  });

  it('normalizes Arabic letters and strips «و» / the article', () => {
    expect(localEventEmoji('مراجعة الأسنان')).toBe('🩺');
    expect(localEventEmoji('والرياضه')).toBe('🏋️');
    expect(localEventEmoji('زيارة للمستشفي')).toBe('🩺');
    expect(localEventEmoji('إجتماع')).toBe('💼');
  });

  it('guarantees every picker output resolves into the 110 bundled Fluent 3D keys', () => {
    const titles = ['بنك', 'تسوق', 'حفلة', 'تأمل', 'سواقة', 'عائلة', 'فواتير', 'برمجة', 'دواء', 'صلاة', 'كلام عشوائي'];
    for (const title of titles) {
      const emoji = localEventEmoji(title);
      const key = emojiKeyFor(emoji);
      expect(key, title).not.toBeNull();
      expect(FLUENT_3D_KEYS.has(key!)).toBe(true);
    }
  });
});

describe('the emoji on screen', () => {
  it('never keeps an answer that belongs to another title and coerces to bundled set', () => {
    const remote = { key: 'مواعيد البنك', emoji: '💰' };
    expect(pickShownEmoji({ key: 'gym', remote, cached: null })).toBe('🏋️');
    expect(pickShownEmoji({ key: 'مواعيد البنك', remote, cached: null })).toBe(coerceToBundled('💰'));
    expect(emojiKeyFor(pickShownEmoji({ key: 'مواعيد البنك', remote, cached: null }))).not.toBeNull();
    expect(pickShownEmoji({ key: '', remote, cached: null })).toBe('');
  });
});

describe('saving before Gemini answers', () => {
  it('updates the saved item with a coerced bundled emoji when Gemini answers late', async () => {
    const { fetchMock, release } = slowFetch();
    const fromForm = pickEventEmojiWithGemini('درس عزف');
    const apply = vi.fn();
    const done = refineSavedEmoji('درس عزف', localEventEmoji('درس عزف'), apply);
    expect(apply).not.toHaveBeenCalled();
    release(answer('🎹'));
    await done;
    const expected = coerceToBundled('🎹');
    expect(apply).toHaveBeenCalledWith(expected);
    expect(await fromForm).toBe(expected);
    expect(emojiKeyFor(expected)).not.toBeNull();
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
    const settled = settleEmoji('موعد مجهول', '📍', 1000);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await settled).toBe('📍');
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
