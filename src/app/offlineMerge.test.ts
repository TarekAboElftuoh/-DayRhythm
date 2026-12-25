import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountHydration } from './accountHydration';
import { applyEntityDelta } from './applyEntityDelta';
import { applyRemoteMeds, MEDS_MERGED_EVENT } from './applyRemoteMeds';
import { confirmSettingsWrite, noteKnownSettings, overlaySettingsOutbox, pruneSettingsOutbox, recordSettingsEdit } from './settingsOutbox';
import { applyDose } from '../hooks/medications/doseMath';
import { mergeMedDoses } from '../hooks/medications/doseMerge';
import { refreshQueuedMeds } from './useMergedMedsPush';
import { MEDS_STORAGE_KEY, MEDS_UPDATED_AT_STORAGE_KEY } from '../hooks/medications/storage';
import { sanitizeMedicationItem } from '../firebase/medSanitizers';
import { DEFAULT_TZ, getDateIsoInTimeZone } from '../engines/prayerEngine';
import type { MedicationItem } from '../types/dayrhythm';

const today = getDateIsoInTimeZone(DEFAULT_TZ);
const fresh = sanitizeMedicationItem({ id: 'm1', name: 'A', times24: ['08:00', '20:00'], remainingDoses: 10, totalDoses: 10 });
const log = (med: MedicationItem, doseKey: string, action: 'take' | 'undo' | 'skip', takenAtMs: number) =>
  applyDose(med, { dateIso: today, todayIso: today, doseKey, action, takenAtMs });
const T = Date.now() - 60_000;

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); },
  });
  vi.stubGlobal('window', new EventTarget());
});

describe('phone and PC log doses offline', () => {
  const phone = log(fresh, '20:00', 'take', T + 2000);
  const pc = log(fresh, '08:00', 'take', T + 1000);

  it.each([[phone, pc], [pc, phone]])('keeps both doses and charges each once', (base, other) => {
    const merged = mergeMedDoses(base, other, today);
    expect([...merged.doseLog![today]].sort()).toEqual(['08:00', '20:00']);
    expect(merged.remainingDoses).toBe(8);
    expect(merged.takenDates).toContain(today);
    expect(mergeMedDoses(merged, other, today)).toEqual(merged);
  });

  it('keeps a skip, lets a newer undo win, and survives sanitizing', () => {
    const skipped = log(fresh, '08:00', 'skip', T);
    expect(mergeMedDoses(phone, skipped, today).skippedDoseLog![today]).toEqual(['08:00']);
    const undone = sanitizeMedicationItem(log(pc, '08:00', 'undo', T + 5000));
    const merged = mergeMedDoses(pc, undone, today);
    expect(merged.doseLog![today]).toBeUndefined();
    expect(merged.remainingDoses).toBe(10);
  });

  it.each([T + 3000, T + 500])('writes back a dose the PC lacks, even with no ledger there (PC at %s)', (pcAt) => {
    const state = { medicationsRef: { current: [phone] }, setMedications: vi.fn(), activeTimeZone: DEFAULT_TZ };
    localStorage.setItem(MEDS_UPDATED_AT_STORAGE_KEY, String(T + 2000));
    const pushed = vi.fn();
    window.addEventListener(MEDS_MERGED_EVENT, pushed);
    applyRemoteMeds({ medications: [fresh], medicationsUpdatedAt: pcAt } as never, state);
    expect(state.medicationsRef.current[0].doseLog![today]).toEqual(['20:00']);
    expect(state.medicationsRef.current[0].remainingDoses).toBe(9);
    expect(pushed).toHaveBeenCalledOnce();
  });

  it('puts the merged list into a patch queued before the merge, keeping one-sided medications', () => {
    const added = sanitizeMedicationItem({ id: 'm2', name: 'B' });
    const state = { medicationsRef: { current: [phone, added] }, setMedications: vi.fn(), activeTimeZone: DEFAULT_TZ };
    localStorage.setItem(MEDS_UPDATED_AT_STORAGE_KEY, String(T + 2000));
    applyRemoteMeds({ medications: [pc], medicationsUpdatedAt: T + 1000 } as never, state);
    const queued = refreshQueuedMeds({ medications: [phone] } as never) as { medications: MedicationItem[] };
    expect(queued.medications.map((m) => m.id)).toEqual(['m1', 'm2']);
    expect([...queued.medications[0].doseLog![today]].sort()).toEqual(['08:00', '20:00']);
  });

  it('does not look newer after offline retries, so a later PC edit survives', () => {
    const state = { medicationsRef: { current: [phone] }, setMedications: vi.fn((list) => list), activeTimeZone: DEFAULT_TZ };
    localStorage.setItem(MEDS_UPDATED_AT_STORAGE_KEY, String(T + 2000));
    const cached = { medications: [fresh], medicationsUpdatedAt: T + 1000 } as never;
    applyRemoteMeds(cached, state);
    applyRemoteMeds(cached, state);
    expect(Number(localStorage.getItem(MEDS_UPDATED_AT_STORAGE_KEY))).toBe(T + 2000);
    applyRemoteMeds({ medications: [{ ...pc, name: 'Renamed' }], medicationsUpdatedAt: T + 3000 } as never, state);
    expect(state.medicationsRef.current[0].name).toBe('Renamed');
    expect([...state.medicationsRef.current[0].doseLog![today]].sort()).toEqual(['08:00', '20:00']);
  });

  it('merges the older cloud list after reconnect and asks to write the result back', () => {
    const state = { medicationsRef: { current: [phone] }, setMedications: vi.fn(), activeTimeZone: DEFAULT_TZ };
    localStorage.setItem(MEDS_STORAGE_KEY, JSON.stringify([phone]));
    localStorage.setItem(MEDS_UPDATED_AT_STORAGE_KEY, String(T + 2000));
    const pushed = vi.fn();
    window.addEventListener(MEDS_MERGED_EVENT, pushed);
    const session = new AccountHydration('u1');
    const apply = (fields: Record<string, unknown>) => applyRemoteMeds(fields as never, state);
    session.applyFields({ medications: [phone], medicationsUpdatedAt: T + 2000 }, () => {});
    session.applyBaseline({}, apply);
    const cloud = { medications: [pc], medicationsUpdatedAt: T + 1000, updatedAtMs: T + 1000 };
    session.firestore(cloud, apply);
    expect([...state.medicationsRef.current[0].doseLog![today]].sort()).toEqual(['08:00', '20:00']);
    expect(Number(localStorage.getItem(MEDS_UPDATED_AT_STORAGE_KEY))).toBe(T + 2000);
    expect(pushed).toHaveBeenCalledOnce();
    session.firestore({ ...cloud, medications: state.medicationsRef.current, medicationsUpdatedAt: Date.now() + 5 }, apply);
    expect(pushed).toHaveBeenCalledOnce();
  });
});

describe('settings changed after an offline launch', () => {
  const synced = { lifeProfile: { cupSizeMl: 250, adhanLeadMinutes: 10, currentCityName: 'Cairo' } };
  const offline = { lifeProfile: { ...synced.lifeProfile, adhanLeadMinutes: 20 } } as never;
  const cloud = { lifeProfile: { ...synced.lifeProfile, cupSizeMl: 400 }, updatedAtMs: 1000 };

  it('survives a restart and reconnect, keeping the PC sibling edit', () => {
    noteKnownSettings('u1', synced);
    recordSettingsEdit('u1', offline, 2000);
    const { data, fields } = overlaySettingsOutbox('u1', cloud);
    expect(fields).toEqual(['lifeProfile']);
    expect(data.lifeProfile).toMatchObject({ adhanLeadMinutes: 20, cupSizeMl: 400 });
    pruneSettingsOutbox('u1', cloud);
    expect(overlaySettingsOutbox('u1', cloud).fields).toEqual(['lifeProfile']);
    confirmSettingsWrite('u1', data);
    expect(overlaySettingsOutbox('u1', cloud).fields).toEqual([]);
  });

  it('is not clobbered by a buffered stale snapshot', () => {
    noteKnownSettings('u1', synced);
    recordSettingsEdit('u1', offline, 2000);
    const session = new AccountHydration('u1');
    const state: Record<string, unknown> = {};
    const apply = (fields: Record<string, unknown>) => { Object.assign(state, fields); };
    session.firestore(cloud, apply);
    session.applyBaseline(overlaySettingsOutbox('u1', cloud).data, apply);
    expect(state.lifeProfile).toMatchObject({ adhanLeadMinutes: 20 });
  });

  it('forgets an unconfirmed edit the user reverts', () => {
    noteKnownSettings('u1', synced);
    recordSettingsEdit('u1', offline, 2000);
    noteKnownSettings('u1', offline);
    recordSettingsEdit('u1', synced as never, 3000);
    expect(overlaySettingsOutbox('u1', cloud).fields).toEqual([]);
  });

  it('yields to a newer cloud change of the same value', () => {
    noteKnownSettings('u1', synced);
    recordSettingsEdit('u1', offline, 2000);
    const newer = { lifeProfile: { ...synced.lifeProfile, adhanLeadMinutes: 5 }, updatedAtMs: 3000 };
    expect(overlaySettingsOutbox('u1', newer).fields).toEqual([]);
  });

  it('records nothing on a fresh install or for location fields', () => {
    recordSettingsEdit('u1', offline, 2000);
    expect(overlaySettingsOutbox('u1', cloud).fields).toEqual([]);
    noteKnownSettings('u1', synced);
    recordSettingsEdit('u1', { lifeProfile: { ...synced.lifeProfile, currentCityName: 'Giza' } } as never, 2000);
    expect(overlaySettingsOutbox('u1', cloud).fields).toEqual([]);
  });
});

describe('a traveller merges doses on the local date, not the Cairo date', () => {
  // 23:00 UTC on 9 March is already 10 March in Cairo and still 9 March in Los Angeles.
  const NOW = Date.parse('2026-03-09T23:00:00Z');
  const LA = 'America/Los_Angeles';
  const localDay = '2026-03-09';
  const med = sanitizeMedicationItem({ id: 'm1', name: 'A', times24: ['08:00'], remainingDoses: 10, totalDoses: 10 });
  const logged = applyDose(med, { dateIso: localDay, todayIso: localDay, doseKey: '08:00', action: 'take', takenAtMs: NOW - 5000 });

  beforeEach(() => { vi.useFakeTimers({ now: NOW }); });
  afterEach(() => { vi.useRealTimers(); });

  it.each(['list', 'delta'])('marks the other device\'s dose as today\'s through the %s merge', (path) => {
    localStorage.setItem(MEDS_UPDATED_AT_STORAGE_KEY, String(NOW - 1000));
    const state = {
      medicationsRef: { current: [med] }, setMedications: vi.fn(), activeTimeZone: LA,
      lastSpircFullStateRef: { current: {} }, lastServerFieldsRef: { current: {} }, localWriteLockUntilRef: { current: 0 },
    };
    if (path === 'list') applyRemoteMeds({ medications: [logged], medicationsUpdatedAt: NOW - 2000 } as never, state);
    else applyEntityDelta('med:m1', { ...logged }, false, state as never, NOW - 2000);
    expect(state.medicationsRef.current[0].takenDateKey).toBe(localDay);
    expect(state.medicationsRef.current[0].takenDosesToday).toEqual(['08:00']);
  });
});
