import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkForGitHubReleaseUpdate } from '../services/updateCheckService';
import { runAppUpdateCheck } from './runAppUpdateCheck';

vi.mock('../services/updateCheckService', () => ({
  checkForGitHubReleaseUpdate: vi.fn(async () => null),
}));

const makeActions = () => ({ setIsCheckingUpdates: vi.fn(), setAvailableUpdate: vi.fn(), showToast: vi.fn() });

describe('manual update check (useUpdatesAndSignOut)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(checkForGitHubReleaseUpdate).mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('delegates to Android without a second GitHub request from JS', () => {
    const checkForUpdates = vi.fn();
    vi.stubGlobal('window', { DayRhythmNative: { checkForUpdates }, setTimeout });
    const actions = makeActions();

    runAppUpdateCheck(actions);

    expect(checkForUpdates).toHaveBeenCalledTimes(1);
    expect(checkForGitHubReleaseUpdate).not.toHaveBeenCalled();
    vi.advanceTimersByTime(8000);
    expect(actions.setIsCheckingUpdates).toHaveBeenLastCalledWith(false);
  });

  it('delegates to Windows WebView2 without a second GitHub request from JS', () => {
    const postMessage = vi.fn();
    vi.stubGlobal('window', { chrome: { webview: { postMessage } }, setTimeout });

    runAppUpdateCheck(makeActions());

    expect(postMessage).toHaveBeenCalledWith('check-updates');
    expect(checkForGitHubReleaseUpdate).not.toHaveBeenCalled();
  });

  it('still checks GitHub from JS on pure Web/PWA', async () => {
    vi.stubGlobal('window', { setTimeout });
    vi.stubGlobal('navigator', {});
    const actions = makeActions();

    runAppUpdateCheck(actions);
    await vi.runAllTimersAsync();

    expect(checkForGitHubReleaseUpdate).toHaveBeenCalledWith({ force: true });
    expect(actions.setIsCheckingUpdates).toHaveBeenLastCalledWith(false);
  });
});
