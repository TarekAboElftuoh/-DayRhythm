import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from 'firebase/auth';
import type { CalendarActionProposal, GoogleCalendarEventItem } from '../types/dayrhythm';

/** One simulated device: its own storage, window (native bridge included) and Google token. */
interface Device { token: string | null; mem: Map<string, string>; win: EventTarget & { DayRhythmNative?: object } }
const m = vi.hoisted(() => ({ token: null as string | null, renewed: null as string | null, effects: [] as Array<() => void>, count: vi.fn() }));

vi.mock('react', () => ({
  useCallback: (fn: unknown) => fn,
  useRef: (v: unknown) => ({ current: v }),
  useState: (init: unknown) => {
    const value = typeof init === 'function' ? (init as () => unknown)() : init;
    return [value, typeof value === 'number' ? m.count : vi.fn()];
  },
  useEffect: (effect: () => void) => m.effects.push(effect),
}));
vi.mock('../services/googleCalendarAuth', () => ({
  getCalendarAccessToken: () => m.token,
  getOrRefreshCalendarAccessToken: async () => m.token ?? m.renewed,
}));
vi.mock('../services/api/transport', () => ({ apiFetchJson: vi.fn(), hasSameOriginBackend: () => false }));
vi.mock('../services/firebaseIdToken', () => ({ getFirebaseIdToken: vi.fn() }));
vi.mock('./useDayTaskActionExecutor', () => ({ useDayTaskActionExecutor: () => vi.fn() }));
vi.mock('./useAlertSnoozeHandler', () => ({ cancelTargetAlarms: vi.fn() }));

import { setActiveSpircHandle, setSpircHydrated } from '../services/spirc/entityBus';
import { applyEntityDelta, type EntityDeltaCtx } from './applyEntityDelta';
import { useCalendarActionExecutor, type UseCalendarActionExecutorParams } from './useCalendarActionExecutor';
import { useWorkspaceActions, type UseWorkspaceActionsParams } from './useWorkspaceActions';
import { readGoogleOfflineQueue, writeGoogleOfflineQueue } from '../utils/appHelpers/googleActions';

const user = { uid: 'u1', email: 'a@b.c' } as User;
const create = (title: string): CalendarActionProposal => ({
  operation: 'create', calendarId: 'primary', title, dateIso: '2026-12-24', startTime24: '15:00', durationMinutes: 30,
});
const settle = async () => {
  for (let i = 0; i < 3; i += 1) { await vi.dynamicImportSettled(); await vi.advanceTimersByTimeAsync(0); }
};

/** What left the current device over live sync. */
let wire: Array<{ id: string; json: string | null }> = [];
const takeWire = () => wire.splice(0);
const google = new Map<string, string>();
const googleFetch = vi.fn(async (url: string, init: RequestInit) => {
  const body = init.body ? JSON.parse(String(init.body)) as { id: string; summary: string } : null;
  const reply = (status: number, json: object = {}) => ({ ok: status < 400, status, json: async () => json });
  const id = body?.id ?? decodeURIComponent(url.split('/events/')[1] ?? '');
  if (init.method === 'POST' && google.has(id)) return reply(409);
  if (init.method === 'DELETE') { google.delete(id); return reply(204); }
  google.set(id, body!.summary);
  return reply(200, { id });
});

const newDevice = (kind: 'pc' | 'phone'): Device => ({
  token: null, mem: new Map(),
  win: Object.assign(new EventTarget(), kind === 'phone' ? { DayRhythmNative: { requestGoogleAccessToken: () => {} } } : {}),
});
function use(d: Device): void {
  m.token = d.token;
  m.renewed = d.win.DayRhythmNative ? 'phone-token' : null;
  vi.stubGlobal('window', d.win);
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => d.mem.get(k) ?? null, setItem: (k: string, v: string) => void d.mem.set(k, v), removeItem: (k: string) => void d.mem.delete(k),
  });
}

function open(d: Device, googleLinkState: UseWorkspaceActionsParams['googleLinkState'] = 'online') {
  use(d);
  m.effects.length = 0;
  const view = { events: [] as GoogleCalendarEventItem[] };
  const setCalendarEvents = (n: React.SetStateAction<GoogleCalendarEventItem[]>) => {
    view.events = typeof n === 'function' ? n(view.events) : n;
  };
  const { executeCalendarActionsNow } = useCalendarActionExecutor({
    activeTimeZone: 'Africa/Cairo', get calendarEvents() { return view.events; }, firebaseUser: user, clientIdRef: { current: 'c' },
    recentlyCreatedEventIdsRef: { current: new Set() }, acknowledgedBlockIdsRef: { current: new Set() },
    setOfflineBlocks: vi.fn(), setCalendarEvents, setCompletedOverrides: vi.fn(), setLastDeletedWorkspaceItem: vi.fn(),
    handleWorkspaceUnauthorized: vi.fn(), fetchCalendarEvents: vi.fn(async () => {}), emitCrossDeviceSync: vi.fn(),
    appendChangelog: vi.fn(), showToast: vi.fn(),
  } as unknown as UseCalendarActionExecutorParams);
  const api = useWorkspaceActions({
    activeTimeZone: 'Africa/Cairo', authUser: user, needsAuth: false, googleLinkState, get calendarEvents() { return view.events; },
    dayTasks: {} as never, lastDeletedWorkspaceItem: null, restoredOpIdsRef: { current: new Set() }, setCalendarEvents,
    setLastDeletedWorkspaceItem: vi.fn(), executeCalendarActionsNow, showToast: vi.fn(),
  });
  for (const effect of m.effects.splice(0)) effect();
  return { save: api.handleExecuteCalendarActions, view };
}
/** Delivers frames the way the live-sync client does. */
async function receive(d: Device, frames: typeof wire): Promise<void> {
  use(d);
  for (const f of frames) {
    applyEntityDelta(`setting:${f.id}`, f.json ? JSON.parse(f.json) : {}, f.json === null, {
      applySetting: vi.fn(), onWorkspaceSignal: vi.fn(),
    } as unknown as EntityDeltaCtx, Date.now());
  }
  await settle();
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  wire = [];
  google.clear();
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('fetch', googleFetch);
  setActiveSpircHandle({ sendEntity: (name: string, id: string, obj: unknown) => {
    if (name === 'setting') wire.push({ id, json: obj === null ? null : JSON.stringify(obj) });
    return true;
  } } as never);
  setSpircHydrated(true);
});
afterEach(() => { setSpircHydrated(false); setActiveSpircHandle(null); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('an event added on a PC whose Google session ended reaches the phone', () => {
  it.each(['online', 'unlinked'] as const)('shows on the phone, is saved to Google there, and clears the PC queue (link state %s)', async (link) => {
    const pcDevice = newDevice('pc');
    const phoneDevice = newDevice('phone');
    const pc = open(pcDevice, link);
    await expect(pc.save([create('اجتماع')])).resolves.toMatchObject({ queued: true });
    await settle();
    expect(googleFetch).not.toHaveBeenCalled();
    const sent = takeWire();
    expect(sent).toHaveLength(1);

    const phone = open(phoneDevice);
    await receive(phoneDevice, sent);
    expect(phone.view.events.map((e) => e.summary)).toEqual(['اجتماع']);
    expect([...google]).toEqual([[pc.view.events[0].id, 'اجتماع']]);
    expect(readGoogleOfflineQueue()).toEqual([]);

    await receive(pcDevice, takeWire());
    expect(readGoogleOfflineQueue()).toEqual([]);
    expect(m.count).toHaveBeenLastCalledWith(0);
    expect(pc.view.events.map((e) => e.summary)).toEqual(['اجتماع']);
  });

  it('shows the event on the phone even while the phone has no Google session', async () => {
    const pc = open(newDevice('pc'));
    await pc.save([create('موعد')]);
    await settle();
    const phoneDevice = newDevice('phone');
    const phone = open(phoneDevice);
    const sent = takeWire();
    use(phoneDevice);
    m.renewed = null;
    for (const f of sent) {
      applyEntityDelta(`setting:${f.id}`, JSON.parse(f.json!), false, {} as EntityDeltaCtx, Date.now());
    }
    await settle();
    expect(phone.view.events.map((e) => e.summary)).toEqual(['موعد']);
    expect(readGoogleOfflineQueue()).toHaveLength(1);
    expect(takeWire()).toEqual([]);
  });

  it('sends events that were already waiting once live sync is ready', async () => {
    setSpircHydrated(false);
    const pc = open(newDevice('pc'));
    await pc.save([create('قديم'), create('أقدم')]);
    await settle();
    expect(takeWire()).toEqual([]);
    setSpircHydrated(true);
    await settle();
    expect(takeWire()).toHaveLength(2);
  });

  it('sends an event stuck since an older version, saved without a Google id', async () => {
    const pcDevice = newDevice('pc');
    use(pcDevice);
    writeGoogleOfflineQueue([{ id: 'q_old', kind: 'calendar', createdAtMs: 1, actions: [create('عالق')] }]);
    open(pcDevice);
    await settle();
    const phoneDevice = newDevice('phone');
    const phone = open(phoneDevice);
    await receive(phoneDevice, takeWire());
    expect(phone.view.events.map((e) => e.summary)).toEqual(['عالق']);
    expect(google.size).toBe(1);
    await receive(pcDevice, takeWire());
    expect(readGoogleOfflineQueue()).toEqual([]);
  });

  it('deletes and edits of a sent event follow it instead of cancelling it locally', async () => {
    const pcDevice = newDevice('pc');
    const phoneDevice = newDevice('phone');
    const pc = open(pcDevice);
    await pc.save([create('موعد')]);
    await settle();
    const phone = open(phoneDevice);
    await receive(phoneDevice, takeWire());
    takeWire(); // the phone's confirmation is still on its way
    use(pcDevice);
    const { id: eventId } = pc.view.events[0];
    await pc.save([{ operation: 'update', eventId, calendarId: 'primary', title: 'موعد جديد' }]);
    await settle();
    await receive(phoneDevice, takeWire());
    expect([...google.values()]).toEqual(['موعد جديد']);
    expect(phone.view.events.map((e) => e.summary)).toEqual(['موعد جديد']);
    takeWire();
    use(pcDevice);
    await pc.save([{ operation: 'delete', eventId, calendarId: 'primary', title: 'موعد جديد' }]);
    await settle();
    await receive(phoneDevice, takeWire());
    expect(google.size).toBe(0);
    expect(phone.view.events).toEqual([]);
  });

  it('never doubles an event delivered twice, and a second PC leaves it to the phone', async () => {
    const pc = open(newDevice('pc'));
    await pc.save([create('مرة')]);
    await settle();
    const sent = takeWire();
    const otherPc = newDevice('pc');
    open(otherPc);
    await receive(otherPc, sent);
    expect(readGoogleOfflineQueue()).toEqual([]);
    const phoneDevice = newDevice('phone');
    const phone = open(phoneDevice);
    await receive(phoneDevice, [...sent, ...sent]);
    await receive(phoneDevice, sent);
    expect(google.size).toBe(1);
    expect(phone.view.events).toHaveLength(1);
  });

  it('a phone that was offline does not replay an event the PC saved itself meanwhile', async () => {
    const pcDevice = newDevice('pc');
    const pc = open(pcDevice);
    await pc.save([create('موعد')]);
    await settle();
    const sent = takeWire();
    m.token = 'pc-token';
    pcDevice.win.dispatchEvent(new Event('dayrhythm:google-token-refreshed'));
    await settle();
    expect(google.size).toBe(1);
    expect(takeWire()).toContainEqual({ id: sent[0].id, json: null });
  });

  it('ignores a malformed relay', async () => {
    const phoneDevice = newDevice('phone');
    open(phoneDevice);
    await receive(phoneDevice, [
      { id: 'gcal_op_q_1', json: '{}' }, { id: 'gcal_op_q_2', json: '{"actions":[{"operation":"wipe","title":"x"}]}' },
      { id: 'gcal_op_q_3', json: '{"actions":[null]}' },
    ]);
    expect(readGoogleOfflineQueue()).toEqual([]);
    expect(googleFetch).not.toHaveBeenCalled();
  });
});
