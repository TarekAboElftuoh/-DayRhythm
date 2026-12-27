import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { persistedSetter, saveFlag, saveJson } from './persistedSetter';

const store = new Map<string, string>();
const setItem = vi.fn((k: string, v: string) => { store.set(k, v); });

beforeEach(() => {
  store.clear();
  setItem.mockClear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem });
});
afterEach(() => vi.unstubAllGlobals());

function fakeState<T>(initial: T) {
  const state = { value: initial };
  return { state, rawSet: (update: (prev: T) => T) => { state.value = update(state.value); } };
}

describe('persistedSetter', () => {
  it('writes nothing until the setter is called', () => {
    persistedSetter(fakeState<string[]>([]).rawSet, saveJson('k'));
    expect(setItem).not.toHaveBeenCalled();
  });

  it('persists values and resolved updaters', () => {
    const { state, rawSet } = fakeState<string[]>([]);
    const set = persistedSetter(rawSet, saveJson('k'));
    set(['a']);
    set((prev) => [...prev, 'b']);
    expect(state.value).toEqual(['a', 'b']);
    expect(store.get('k')).toBe('["a","b"]');
  });

  it('skips unchanged state and identical stored strings', () => {
    const { rawSet } = fakeState(false);
    const set = persistedSetter(rawSet, saveFlag('f'));
    set(false);
    expect(setItem).not.toHaveBeenCalled();
    store.set('f', '1');
    set(true);
    expect(setItem).not.toHaveBeenCalled();
  });

  it('keeps the state change when storage throws', () => {
    setItem.mockImplementationOnce(() => { throw new Error('quota'); });
    const { state, rawSet } = fakeState(0);
    persistedSetter(rawSet, saveJson('n'))(2);
    expect(state.value).toBe(2);
  });

  it('does not write while a component using it renders', () => {
    function Probe() {
      persistedSetter(fakeState(true).rawSet, saveFlag('f'));
      return null;
    }
    renderToString(createElement(Probe));
    renderToString(createElement(Probe));
    expect(setItem).not.toHaveBeenCalled();
  });
});

describe('item 9 source guard', () => {
  const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

  it.each([
    'app/useAutoBackupEffects.ts',
    'app/useCoreUiState.ts',
    'app/useThemeAndReactiveSync.ts',
    'components/dashboard/useDayTasks.ts',
    'components/gemini/useGeminiAssistantController.ts',
  ])('%s has no direct localStorage.setItem', (path) => {
    expect(read(path)).not.toContain('localStorage.setItem');
  });

  it('clock hook no longer mirrors chat or silent notifications from an effect', () => {
    const source = read('app/useClockAndNativeAuthEffects.ts');
    expect(source).not.toContain('localStorage.setItem(CHAT_STORAGE_KEY');
    expect(source).not.toContain('SILENT_NOTIFS_STORAGE_KEY');
  });
});
