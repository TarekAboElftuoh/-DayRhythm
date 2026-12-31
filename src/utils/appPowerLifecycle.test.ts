// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { APP_BG_ATTR, startAppPowerLifecycle } from './appPowerLifecycle';

const root = document.documentElement;
let state: DocumentVisibilityState = 'visible';
Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
const go = (next: DocumentVisibilityState) => {
  state = next;
  document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
};

describe('app power lifecycle', () => {
  let stop = () => {};
  afterEach(() => { stop(); state = 'visible'; });

  it('marks the page while hidden and clears it on return', () => {
    stop = startAppPowerLifecycle();
    expect(root.hasAttribute(APP_BG_ATTR)).toBe(false);
    go('hidden');
    expect(root.getAttribute(APP_BG_ATTR)).toBe('1');
    go('visible');
    expect(root.hasAttribute(APP_BG_ATTR)).toBe(false);
  });

  it('is live before any other listener runs on return', () => {
    stop = startAppPowerLifecycle();
    go('hidden');
    let seen: boolean | null = null;
    const other = () => { seen = root.hasAttribute(APP_BG_ATTR); };
    document.addEventListener('visibilitychange', other);
    go('visible');
    document.removeEventListener('visibilitychange', other);
    expect(seen).toBe(false);
  });

  it('never sticks when Android repeats the event', () => {
    stop = startAppPowerLifecycle();
    go('hidden'); go('hidden'); go('visible'); go('visible'); go('visible');
    expect(root.hasAttribute(APP_BG_ATTR)).toBe(false);
  });

  it('starts paused when launched hidden, and cleans up', () => {
    state = 'hidden';
    stop = startAppPowerLifecycle();
    expect(root.hasAttribute(APP_BG_ATTR)).toBe(true);
    stop();
    expect(root.hasAttribute(APP_BG_ATTR)).toBe(false);
  });
});
