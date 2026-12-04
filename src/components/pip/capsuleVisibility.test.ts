import { afterEach, describe, expect, it, vi } from 'vitest';
import { subscribeCapsuleVisibility } from './capsuleVisibility';

const winPrefs = (detail: Record<string, unknown>) => new CustomEvent('dayrhythm:win-prefs', { detail });

describe('Windows capsule hide sync', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('follows native hide/show and ignores payloads from older shells', () => {
    const target = new EventTarget();
    vi.stubGlobal('window', target);
    const onChange = vi.fn();
    const unsubscribe = subscribeCapsuleVisibility(onChange);

    target.dispatchEvent(winPrefs({ autoLaunch: true }));
    expect(onChange).not.toHaveBeenCalled();
    target.dispatchEvent(winPrefs({ autoLaunch: true, capsuleVisible: false }));
    target.dispatchEvent(winPrefs({ capsuleVisible: true }));
    expect(onChange.mock.calls).toEqual([[false], [true]]);

    unsubscribe();
    target.dispatchEvent(winPrefs({ capsuleVisible: false }));
    expect(onChange).toHaveBeenCalledTimes(2);
  });
});
