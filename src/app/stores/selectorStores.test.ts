// @vitest-environment happy-dom
/** Audit 3.4: a tick or a sync change re-renders its readers and nothing else. */
import { createElement } from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { selectSaveStatusOwner, publishSaveStatus } from '../../services/cloudState/saveStatus';
import {
  createMinuteSelector, seedMinuteTick, seedQuietRemainingSec, setMinuteTick, setQuietRemainingSec,
  useCurrentMinuteTick, useMinuteDerived, useQuietCountdown,
} from './clockStore';
import {
  resetSyncStatus, setFirestoreSynced, setGoogleDriveSynced, setIsSyncingGoogleDrive, triggerSyncPulse, useSyncStatus,
} from './syncStatusStore';

const renders: Record<string, number> = {};
const seen: Record<string, unknown> = {};
const reader = (name: string, useValue: () => unknown) => function Reader() {
  renders[name] = (renders[name] ?? 0) + 1;
  seen[name] = useValue();
  return null;
};
const isEvening = (minute: number) => ({ evening: minute >= 1080 });

const Minute = reader('minute', () => useCurrentMinuteTick());
const Paused = reader('paused', () => useCurrentMinuteTick(false));
const Evening = reader('evening', () => useMinuteDerived(isEvening));
const Quiet = reader('quiet', useQuietCountdown);
const Synced = reader('synced', () => useSyncStatus((s) => s.isSynced));
const Uploading = reader('uploading', () => useSyncStatus((s) => s.isSyncingGoogleDrive));
const Pulse = reader('pulse', () => useSyncStatus((s) => s.syncPulseSeq));
const SaveError = reader('saveError', () => useSyncStatus((s) => s.syncErrorState));
const Sibling = reader('sibling', () => null);
const App = () => [Minute, Paused, Evening, Quiet, Synced, Uploading, Pulse, SaveError, Sibling].map((Part, key) => createElement(Part, { key }));

/** Which components rendered while `change` ran. */
function rendered(change: () => void): string[] {
  const before = { ...renders };
  act(change);
  return Object.keys(renders).filter((name) => renders[name] !== before[name]).sort();
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  seedMinuteTick(600);
  seedQuietRemainingSec(0);
  resetSyncStatus();
  selectSaveStatusOwner(null);
  render(createElement(App));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('clockStore', () => {
  it('re-renders only the minute reader on a tick', () => {
    expect(rendered(() => setMinuteTick(601))).toEqual(['minute']);
    expect(seen.minute).toBe(601);
    expect(rendered(() => setMinuteTick(601))).toEqual([]);
  });

  it('re-renders a derived reader only when its result changes', () => {
    expect(rendered(() => setMinuteTick(1079))).toEqual(['minute']);
    expect(rendered(() => setMinuteTick(1080))).toEqual(['evening', 'minute']);
    expect(seen.evening).toEqual({ evening: true });
  });

  it('keeps the quiet countdown apart from the minute', () => {
    expect(rendered(() => setQuietRemainingSec(1800))).toEqual(['quiet']);
    expect(rendered(() => setQuietRemainingSec((s) => s - 60))).toEqual(['quiet']);
    expect(seen.quiet).toBe(1740);
  });

  it('computes once a minute and keeps the reference while the content is equal', () => {
    const compute = vi.fn((minute: number) => ({ hour: Math.floor(minute / 60) }));
    const read = createMinuteSelector(compute);
    const first = read();
    read();
    expect(compute).toHaveBeenCalledTimes(1);
    act(() => setMinuteTick(601));
    expect(read()).toBe(first);
    act(() => setMinuteTick(660));
    expect(read()).toEqual({ hour: 11 });
  });
});

describe('syncStatusStore', () => {
  it('re-renders only the readers of the field that changed', () => {
    expect(rendered(() => setFirestoreSynced(true))).toEqual(['synced']);
    expect(rendered(() => setGoogleDriveSynced(true))).toEqual([]); // already synced
    expect(rendered(() => setIsSyncingGoogleDrive(true))).toEqual(['uploading']);
    expect(rendered(triggerSyncPulse)).toEqual(['pulse']);
  });

  it('reports a failed and a recovered save from the save queue', () => {
    act(() => selectSaveStatusOwner('u1'));
    const failed = { lastConfirmedSavedAt: null, consecutiveFailures: 8, exhausted: true };
    expect(rendered(() => publishSaveStatus('u1', failed))).toEqual(['saveError']);
    expect(seen.saveError).toBe('save_failed');
    expect(rendered(() => publishSaveStatus('u1', { ...failed, exhausted: false }))).toEqual(['saveError']);
    expect(seen.saveError).toBe('none');
  });
});
