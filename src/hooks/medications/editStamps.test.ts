// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyEntityDelta } from '../../app/applyEntityDelta';
import { applyRemoteMeds } from '../../app/applyRemoteMeds';
import { sanitizeMedicationItem } from '../../firebase/medSanitizers';
import { setActiveSpircHandle, setSpircHydrated } from '../../services/spirc/entityBus';
import type { SpircClusterHandle } from '../../services/spircClient';
import type { MedicationItem } from '../../types/dayrhythm';
import { persistedSetter, saveJson } from '../../utils/persistedSetter';
import { useMedicationActions } from '../useMedications';
import { applyDose } from './doseMath';
import { loadMedicationsUpdatedAt, loadSavedMedications, MEDS_STORAGE_KEY, MEDS_UPDATED_AT_STORAGE_KEY } from './storage';

const TZ = 'UTC';
const med = (id: string) => sanitizeMedicationItem({ id, name: `Med ${id}`, times24: ['08:00'], remainingDoses: 10 });
const sendEntity = vi.fn(() => true);
const push = vi.fn<(patch: { medications: MedicationItem[] }) => void>();
const stored = (id: string) => loadSavedMedications().find((m) => m.id === id);
const pushed = (id: string) => push.mock.lastCall?.[0].medications.find((m) => m.id === id);

/** The real hook on the real persisted setter: the setter's own save used to wipe the stamp. */
function openApp() {
  const start = [med('a'), med('b')];
  localStorage.setItem(MEDS_STORAGE_KEY, JSON.stringify(start));
  const { result } = renderHook(() => {
    const [medications, setRaw] = useState(start);
    const [setMedications] = useState(() => persistedSetter(setRaw, saveJson(MEDS_STORAGE_KEY)));
    const actions = useMedicationActions({
      medications, setMedications, activeTimeZone: TZ, showToast: vi.fn(), pushToTasksVaultImmediately: push,
      pushFullCloudBackupImmediately: vi.fn(), getEffectiveUid: () => '', clientIdRef: { current: 'c' },
      onMedicationConfirmedAlertCleanup: vi.fn(), triggerHapticWaveform: vi.fn(),
    });
    return { ...actions, medications };
  });
  return result;
}

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-31T09:00:00Z'));
  setActiveSpircHandle({ sendEntity } as unknown as SpircClusterHandle);
  setSpircHydrated(true);
});
afterEach(() => {
  cleanup();
  setActiveSpircHandle(null);
  setSpircHydrated(false);
  vi.useRealTimers();
  vi.clearAllMocks();
});

const tick = () => vi.setSystemTime(Date.now() + 1000);

describe('a medication edit keeps its stamp', () => {
  it('in state, in storage, and in the next push for another medication', () => {
    const app = openApp();
    const at = Date.now();
    act(() => app.current.handleRefillMedication('a', 40));
    expect(app.current.medications[0]).toMatchObject({ remainingDoses: 40, editedAtMs: at });
    expect(stored('a')?.editedAtMs).toBe(at);
    tick();
    act(() => app.current.handleRefillMedication('b', 50));
    expect(pushed('a')?.editedAtMs).toBe(at);
    expect(pushed('b')?.editedAtMs).toBe(at + 1000);
  });

  it('when the assistant edits it, which also reaches live sync', async () => {
    const app = openApp();
    await act(async () => {
      await app.current.handleExecuteMedicationActions([{ operation: 'update', medicationId: 'a', name: 'Renamed' }]);
    });
    expect(stored('a')).toMatchObject({ name: 'Renamed', editedAtMs: Date.now() });
    expect(pushed('a')?.editedAtMs).toBe(Date.now());
    expect(sendEntity).toHaveBeenCalledExactlyOnceWith('med', 'a', expect.objectContaining({ name: 'Renamed' }));
  });

  it('while a logged dose is not an edit, so it cannot outrank one made elsewhere', () => {
    const app = openApp();
    act(() => app.current.handleToggleMedication('a', '08:00'));
    expect(app.current.medications[0]).toMatchObject({ remainingDoses: 9 });
    expect(stored('a')?.editedAtMs).toBeUndefined();
    expect(sendEntity).toHaveBeenCalledOnce();
  });
});

describe('an offline edit meets an older copy from another device', () => {
  const day = '2026-12-31';
  const theirs = () => applyDose(med('a'), { dateIso: day, todayIso: day, doseKey: '08:00', action: 'take', takenAtMs: Date.now() });
  const ctx = (medications: MedicationItem[]) => ({
    activeTimeZone: TZ, medicationsRef: { current: medications }, setMedications: vi.fn(),
    lastSpircFullStateRef: { current: {} }, lastServerFieldsRef: { current: {} },
  });
  const editOffline = () => {
    const app = openApp();
    act(() => app.current.handleRefillMedication('a', 40));
    tick();
    return app.current.medications;
  };

  it('keeps the edit and their dose when their whole list is newer', () => {
    const target = ctx(editOffline());
    applyRemoteMeds({ medications: [theirs(), med('b')], medicationsUpdatedAt: loadMedicationsUpdatedAt() + 1000 } as never, target);
    expect(target.medicationsRef.current[0]).toMatchObject({ remainingDoses: 39, doseLog: { [day]: ['08:00'] } });
  });

  it('keeps the edit and their dose when a newer live frame arrives, and sends the result back', () => {
    const target = ctx(editOffline());
    const before = Number(localStorage.getItem(MEDS_UPDATED_AT_STORAGE_KEY));
    applyEntityDelta('med:a', theirs() as unknown as Record<string, unknown>, false, target as never, before + 1000);
    expect(target.medicationsRef.current[0]).toMatchObject({ remainingDoses: 39, doseLog: { [day]: ['08:00'] } });
    expect(loadMedicationsUpdatedAt()).toBeGreaterThan(before);
  });
});
