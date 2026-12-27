import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { collectRawAppData } from '../utils/rawDataExport';
import { QUARANTINE_STORAGE_KEY, quarantineOptionalCaches, safeModeUrl } from '../utils/safeMode';
import { ErrorBoundary } from './ErrorBoundary';

function memoryStorage(initial: Record<string, string>): Storage {
  const data = new Map(Object.entries(initial));
  return {
    get length() { return data.size; },
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k, v); },
    removeItem: (k: string) => { data.delete(k); },
    clear: () => data.clear(),
  };
}

describe('ErrorBoundary recovery', () => {
  it('offers export and safe mode on the crash screen', () => {
    const boundary = new ErrorBoundary({ children: createElement('div') });
    boundary.state = { hasError: true, errorMessage: 'boom', errorDetails: '' };
    const html = renderToStaticMarkup(boundary.render() as never);
    expect(html).toContain('تصدير بياناتي');
    expect(html).toContain('فتح في الوضع الآمن');
    expect(html).not.toMatch(/backdrop-|transition-all|active:scale/);
  });

  it('exports app data without credentials, keeping corrupt values', () => {
    const out = collectRawAppData(memoryStorage({
      dayrhythm_medications_v1: '[{"id":"m1"}]',
      dayrhythm_habits_v1: '{broken',
      dayrhythm_gemini_api_key_v1: 'AIza-secret',
      dayrhythm_google_oauth_cache_v1: '{"accessToken":"x"}',
      dayrhythm_state_v3: '{"deviceSettings":{"brokerToken":"t","volume":3}}',
      'firebase:authUser:abc': '{"a":1}',
    }));
    expect(out).toEqual({
      dayrhythm_medications_v1: [{ id: 'm1' }],
      dayrhythm_habits_v1: '{broken',
      dayrhythm_state_v3: { deviceSettings: { volume: 3 } },
    });
  });

  it('redacts credentials inside corrupt and nested strings', () => {
    const out = JSON.stringify(collectRawAppData(memoryStorage({
      dayrhythm_state_v3: '{"deviceSettings":{"brokerToken":"s3cret-one","vol',
      dayrhythm_cloud_api_url: 'https://broker.test/?token=s3cret-two',
      dayrhythm_quarantine_v1: JSON.stringify({ a: '{"apiKey":"s3cret-three"}', b: 'AIzaSyS3cretFourValue' }),
    })));
    expect(out).toContain('brokerToken');
    expect(out).not.toMatch(/s3cret/i);
  });

  it('keeps preferences when their copy cannot be stored', () => {
    const storage = memoryStorage({ dayrhythm_capsule_prefs_v1: 'mine' });
    storage.setItem = () => { throw new Error('QuotaExceeded'); };
    expect(quarantineOptionalCaches(storage)).toEqual([]);
    expect(storage.getItem('dayrhythm_capsule_prefs_v1')).toBe('mine');
  });

  it('safe mode moves caches aside and leaves user data alone', () => {
    const storage = memoryStorage({
      dayrhythm_medications_v1: '[1]', dayrhythm_habits_v1: '[2]', dayrhythm_gemini_chats_v1: '[3]',
      dayrhythm_gemini_cache_v2: '{bad', dr_ai_ctx_u1: 'x', dayrhythm_capsule_prefs_v1: '{bad',
    });
    expect(quarantineOptionalCaches(storage)).toHaveLength(3);
    expect(storage.getItem('dayrhythm_gemini_chats_v1')).toBe('[3]');
    expect(storage.getItem('dayrhythm_medications_v1')).toBe('[1]');
    expect(storage.getItem('dayrhythm_habits_v1')).toBe('[2]');
    expect(storage.getItem('dayrhythm_gemini_cache_v2')).toBeNull();
    expect(storage.getItem(QUARANTINE_STORAGE_KEY)).toContain('{bad');
    storage.setItem('dayrhythm_capsule_prefs_v1', 'second');
    quarantineOptionalCaches(storage);
    expect(storage.getItem(QUARANTINE_STORAGE_KEY)).not.toContain('second');
    expect(safeModeUrl('https://app.test/?surface=quick')).toBe('https://app.test/?surface=quick&safeMode=1');
  });
});
