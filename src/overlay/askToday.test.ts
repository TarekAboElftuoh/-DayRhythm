import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WidgetSnapshotV1, WidgetTimelineItem } from '../app/widgetSnapshotBuilder';
import { resetModelPreferences } from '../services/gemini/config';
import { askTodayFromSnapshot, buildTodaySnapshotPrompt } from './askToday';
import { isSnapshotToday, liveNowCard, nextPrayerAt } from './quickToday';

const HOUR = 3_600_000;
// 2026-06-15 in Cairo is UTC+3.
const at = (hour: number, day = 15) => Date.UTC(2026, 5, day, hour - 3);

const item = (title: string, from: number, to: number, completed = false): WidgetTimelineItem => ({
  id: title, kind: 'event', title, emoji: '📅', startMin: from * 60, durationMin: (to - from) * 60,
  startEpochMs: at(from), endEpochMs: at(to), time12h: `${from}:00`, completed, isNow: false,
});

const snapshot: WidgetSnapshotV1 = {
  v: 1, generatedAtMs: at(8), todayIso: '2026-06-15', timeZone: 'Africa/Cairo', theme: 'dark', autoSun: false,
  sunriseEpochMs: 0, maghribEpochMs: 0, sleepEpochMs: 0,
  tasks: [{
    id: 't1', title: 'شراء الخبز', completed: false, priority: 'medium', listId: 'l', isToday: true,
    subtasks: [], doneSubtasks: 0, totalSubtasks: 0,
  }],
  habits: [
    { id: 'h1', title: 'قراءة', emoji: '📖', completed: false, state: 'due', startMin: null, time12h: '', durationMin: 10 },
    { id: 'h2', title: 'تمرين', emoji: '🏃', completed: false, state: 'paused', startMin: null, time12h: '', durationMin: 10 },
  ],
  timeline: [item('اجتماع الصباح', 9, 10), item('درس', 14, 16), item('عشاء', 20, 21)],
  nowCard: {
    title: 'اجتماع الصباح', subtitle: '', emoji: '📅', kind: 'event', isNow: false, time12h: '9:00',
    targetEpochMs: at(9), durationMin: 60,
  },
  prayers: [
    { id: 'dhuhr', nameAr: 'الظهر', adhanMinutes: 780, epochMs: at(13), time12h: '1:00 م', isNext: true, isPassed: false },
    { id: 'asr', nameAr: 'العصر', adhanMinutes: 1000, epochMs: at(17), time12h: '5:00 م', isNext: false, isPassed: false },
  ],
};

describe('overlay reads a snapshot that is hours or days old', () => {
  it('moves the header, schedule and prayer on with the clock', () => {
    const now = at(15);
    expect(liveNowCard(snapshot, at(8))?.title).toBe('اجتماع الصباح');
    expect(liveNowCard(snapshot, now)).toMatchObject({ title: 'درس', isNow: true });
    expect(nextPrayerAt(snapshot, now)?.id).toBe('asr');
    expect(nextPrayerAt(snapshot, at(22))?.id).toBe('dhuhr');
    expect(liveNowCard(snapshot, at(22))?.title).toBe('الظهر');

    const prompt = buildTodaySnapshotPrompt('ما القادم؟', snapshot, now);
    expect(prompt).toMatch(/الوقت الآن: 0?3:00 م/);
    expect(prompt).toContain('الصلاة القادمة: العصر');
    expect(prompt).toContain('درس (جارٍ الآن)');
    expect(prompt).not.toContain('اجتماع الصباح');
    expect(prompt).toContain('قراءة');
    expect(prompt).not.toContain('تمرين');
    expect(prompt).toContain('للقراءة فقط');
  });

  it("does not present yesterday's tasks and habits as today's", () => {
    expect(isSnapshotToday(snapshot, at(23))).toBe(true);
    const next = at(9, 16);
    expect(isSnapshotToday(snapshot, next)).toBe(false);
    const prompt = buildTodaySnapshotPrompt('', snapshot, next);
    expect(prompt).toContain('لم تُزامن بعد');
    expect(prompt).not.toContain('شراء الخبز');
    expect(prompt).not.toContain('عادات متبقية');
  });
});

describe('askTodayFromSnapshot states', () => {
  const store = new Map<string, string>();
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
  const fetchMock = vi.fn<typeof fetch>();
  beforeEach(() => {
    store.clear();
    store.set('dayrhythm_gemini_api_key_v1', 'test-key');
    resetModelPreferences();
    fetchMock.mockReset();
    const localStorage = { getItem: (k: string) => store.get(k) ?? null };
    vi.stubGlobal('localStorage', localStorage);
    vi.stubGlobal('window', { localStorage });
    vi.stubGlobal('navigator', { onLine: true });
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('sends nobody online without a key or a connection', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    expect(await askTodayFromSnapshot('x', snapshot)).toEqual({ ok: false, answer: 'لا يوجد اتصال بالإنترنت' });
    store.clear();
    expect(await askTodayFromSnapshot('x', snapshot)).toMatchObject({ ok: false, needsKey: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('stops at a refused key and points to the app', async () => {
    fetchMock.mockImplementation(async () => reply(400, { error: { code: 400, message: 'API key not valid.' } }));
    expect(await askTodayFromSnapshot('x', snapshot)).toMatchObject({ ok: false, needsKey: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('names the quota limit after both models refuse', async () => {
    fetchMock.mockImplementation(async () => reply(429, { error: { code: 429, status: 'RESOURCE_EXHAUSTED' } }));
    const res = await askTodayFromSnapshot('x', snapshot);
    expect(res.answer).toContain('وصلت لحد طلبات Gemini');
    expect(res.needsKey).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('falls to the second model and hides thinking text', async () => {
    fetchMock.mockImplementationOnce(async () => reply(500, { error: { code: 500, message: 'Internal' } }));
    fetchMock.mockImplementationOnce(async () => reply(200, {
      candidates: [{ content: { parts: [{ text: 'secret plan', thought: true }, { text: ' عندك درس ' }] } }],
    }));
    expect(await askTodayFromSnapshot('x', snapshot)).toEqual({ ok: true, answer: 'عندك درس' });
  });

  it('reports a timeout in Arabic and stays silent when cancelled', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(() => new Promise<Response>(() => {}));
    const slow = askTodayFromSnapshot('x', snapshot);
    await vi.advanceTimersByTimeAsync(10 * HOUR / 1000);
    expect((await slow).answer).toContain('تأخر رد Gemini');

    const ctrl = new AbortController();
    const cancelled = askTodayFromSnapshot('x', snapshot, ctrl.signal);
    ctrl.abort();
    expect(await cancelled).toEqual({ ok: false, answer: '' });
  });
});
