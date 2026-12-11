import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveSurface } from '../main';
import { buildTodaySnapshotPrompt } from './askToday';
import { readQuickSnapshot, submitQuickTask } from './quickBridge';

afterEach(() => vi.unstubAllGlobals());

describe('resolveSurface & quick overlay helpers', () => {
  it('resolves ?surface=quick to quick and everything else to main', () => {
    expect(resolveSurface('?surface=quick')).toBe('quick');
    expect(resolveSurface('?foo=1&surface=quick')).toBe('quick');
    expect(resolveSurface('')).toBe('main');
    expect(resolveSurface('?surface=main')).toBe('main');
    expect(resolveSurface('?surface=other')).toBe('main');
  });

  it('guards window.DayRhythmQuick snapshot reads and add_task submissions without localStorage', () => {
    const enqueueAction = vi.fn<(actionJson: string) => boolean>(() => true);
    vi.stubGlobal('window', {
      DayRhythmQuick: {
        getSnapshotJson: () => JSON.stringify({
          v: 1, generatedAtMs: 1, todayIso: '2026-06-15', timeZone: 'Africa/Cairo',
          theme: 'dark', autoSun: false, sunriseEpochMs: 0, maghribEpochMs: 0, sleepEpochMs: 0,
          tasks: [], habits: [], timeline: [], nowCard: null, prayers: [],
        }),
        enqueueAction,
      },
    });

    const snap = readQuickSnapshot();
    expect(snap?.v).toBe(1);
    expect(buildTodaySnapshotPrompt('ما القادم؟', snap)).toContain('2026-06-15');

    expect(submitQuickTask('   ').ok).toBe(false);
    expect(submitQuickTask('a'.repeat(201)).ok).toBe(false);
    const ok = submitQuickTask('مراجعة الدرس', 123456);
    expect(ok.ok).toBe(true);
    expect(enqueueAction).toHaveBeenCalledTimes(1);
    expect(JSON.parse(enqueueAction.mock.calls[0][0])).toMatchObject({
      kind: 'add_task',
      title: 'مراجعة الدرس',
      timestampMs: 123456,
    });
  });
});
