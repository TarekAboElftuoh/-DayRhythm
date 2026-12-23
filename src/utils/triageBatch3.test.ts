import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseExplicitClockMinutes } from '../services/geminiSanitizer/guardTypes';
import { computeEventRangeInTimeZone } from '../engines/prayer/astronomy';
import { isLiveTransition } from '../app/alarmOccurrenceGuard';
import { cancelSnoozeTimersForTarget, snoozeTargetMap } from '../app/alertSnoozeTimers';
import { classifyLane } from '../ai/laneIntent';
import { routeForChat } from '../services/gemini/modelRouter';
import { sanitizeMedicationItem } from '../firebase/medSanitizers';
import { sanitizeDynamicHabit } from '../firebase/sanitizeHabit';
import { sanitizeMemoryItem } from '../firebase/memoriesRepo';
import { TIME_24_RE } from '../firebase/sanitizeShared';
import { mergeFirestoreSnapshot } from '../components/dashboard/dayTaskLww';
import { mergeHabitLists } from '../utils/habitMerge';
import { createPersistQueue } from '../services/cloudState/persistQueue';
import { nextOccurrenceIso } from '../components/dashboard/dayTaskRecurrence';
import { calendarEventsToBlocks } from '../engines/rhythm/calendarEventBlocks';
import { CALENDAR_SCOPES } from '../services/googleOAuthStorage';
import { hasPermanentLink, OFFLINE_ACCESS_SCOPES } from '../services/googleOfflineAccess';
import { engineStatus } from '../components/gemini/engineCopy';
import type { DayTask } from '../types/rhythm/dayTask';
import type { DynamicHabit } from '../types/dayrhythm';

afterEach(() => {
  snoozeTargetMap.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Master Triage Batch 3 P0/P1 regressions', () => {
  it('parses Arabic 12h ص/م times accurately (#18)', () => {
    expect(parseExplicitClockMinutes('12:00 ص')).toBe(0);
    expect(parseExplicitClockMinutes('12:00 م')).toBe(720);
    expect(parseExplicitClockMinutes('3:00 م')).toBe(900);
    expect(parseExplicitClockMinutes('3:00 ص')).toBe(180);
    expect(parseExplicitClockMinutes('7:30 مساءً')).toBe(19 * 60 + 30);
  });

  it('keeps endDateTime > startDateTime across Egypt DST fall-back and catches spring-forward alarms (#18)', () => {
    const fallBack = computeEventRangeInTimeZone('2026-10-29', '23:30', 60, 'Africa/Cairo');
    expect(Date.parse(fallBack.endDateTime) - Date.parse(fallBack.startDateTime)).toBe(60 * 60_000);
    const springFwd = computeEventRangeInTimeZone('2026-04-24', '00:30', 60, 'Africa/Cairo');
    expect(Date.parse(springFwd.endDateTime) - Date.parse(springFwd.startDateTime)).toBe(60 * 60_000);
    expect(isLiveTransition(1439, 60, 15, 4)).toBe(true);
    expect(isLiveTransition(100, 110, 102, 4)).toBe(false);
  });

  it('cancels snoozed medication timer and returns its occurrenceKey (#8)', () => {
    const clearTimeoutSpy = vi.fn();
    vi.stubGlobal('window', { clearTimeout: clearTimeoutSpy });
    const timerId = 42;
    snoozeTargetMap.set(timerId, {
      medicationId: 'med_bp',
      medicationDoseTime24: '08:00',
      occurrenceKey: 'med_med_bp_2026-05-01_480',
    });
    const cancelled = cancelSnoozeTimersForTarget({ medicationId: 'med_bp', medicationDoseTime24: '08:00' });
    expect(cancelled).toEqual(['med_med_bp_2026-05-01_480']);
    expect(clearTimeoutSpy).toHaveBeenCalledWith(42);
    expect(snoozeTargetMap.has(timerId)).toBe(false);
  });

  it('routes medication status queries to chat and personal explain to action (#9)', () => {
    expect(classifyLane('علاج الضغط خدته النهارده؟')).toBe('chat');
    expect(classifyLane('هل نسيت فيتامين د؟')).toBe('chat');
    expect(classifyLane('ينفع اخد الحديد دلوقتي مع الفطار؟')).toBe('chat');
    expect(classifyLane('علاج الصداع ايه')).toBe('search');
    expect(routeForChat('اشرحلي جدول الأدوية بتاعي')).toBe('action');
  });

  it('guards null elements in cloud sanitizers and preserves un-ACKed dirty DayTasks (#10)', () => {
    expect(sanitizeMedicationItem(null).name).toBeTruthy();
    expect(sanitizeDynamicHabit(null).title).toBeTruthy();
    expect(sanitizeMemoryItem(null).ruleText).toBeTruthy();

    const localTask: DayTask = {
      id: 't_offline_1', title: 'مهمة أوفلاين', listId: 'عام', completed: false,
      priority: 'medium', subtasks: [], createdAt: 1000, updatedAtMs: 2000,
    };
    const res = mergeFirestoreSnapshot([localTask], [], 3000, new Set(['t_offline_1']));
    expect(res.nextAll.map((t) => t.id)).toContain('t_offline_1');
    expect(res.unackedLocalToUpload.map((t) => t.id)).toEqual(['t_offline_1']);

    const remoteHabit = { id: 'h1', title: 'قراءة', status: 'active', anchor: 'any-free-slot', durationMin: 15, completedDates: [] } as DynamicHabit;
    const habitMerge = mergeHabitLists([], [remoteHabit], false, ['h1']);
    expect(habitMerge.next).toEqual([]);
    expect(habitMerge.unseen).toBe(true);
  });

  it('pauses persistQueue retries while offline and flushes on online (#10)', async () => {
    const writes: Array<{ a: number }> = [];
    const listeners = new Map<string, Set<() => void>>();
    const nav = { onLine: false };
    vi.stubGlobal('navigator', nav);
    vi.stubGlobal('window', {
      addEventListener: (ev: string, fn: () => void) => {
        if (!listeners.has(ev)) listeners.set(ev, new Set());
        listeners.get(ev)!.add(fn);
      },
      removeEventListener: (ev: string, fn: () => void) => listeners.get(ev)?.delete(fn),
    });
    const q = createPersistQueue<{ a: number }>({
      delayMs: 5,
      write: async (m) => { writes.push(m); return true; },
    });
    const p = q.enqueue({ a: 1 });
    await q.flush();
    expect(writes).toHaveLength(0);
    expect(q.hasPending()).toBe(true);

    nav.onLine = true;
    listeners.get('online')?.forEach((fn) => fn());
    await p;
    expect(writes).toEqual([{ a: 1 }]);
    q.dispose();
  });

  it('matches /sounds/ via pathname predicate and denies oauth2callback in Workbox (#11)', () => {
    const cfg = readFileSync(resolve(process.cwd(), 'vite.config.ts'), 'utf8');
    expect(cfg).toContain("url.pathname.startsWith('/sounds/')");
    expect(cfg).toContain('oauth2callback');
  });

  it('removes gmail/tasks scopes and gates hasPermanentLink when OAuth env missing (#6, #7)', () => {
    for (const scope of [...CALENDAR_SCOPES, ...OFFLINE_ACCESS_SCOPES]) {
      expect(scope).not.toContain('gmail');
      expect(scope).not.toContain('/auth/tasks');
    }
    expect(hasPermanentLink('u1')).toBe(false);
  });

  it('validates TIME_24_RE, completion recurrence, multi-day all-day blocks, and degraded/no_key status (#18, #19, #21)', () => {
    expect(TIME_24_RE.test('23:59')).toBe(true);
    expect(TIME_24_RE.test('24:00')).toBe(false);
    expect(TIME_24_RE.test('29:15')).toBe(false);

    expect(nextOccurrenceIso({ freq: 'weekly', interval: 1, basis: 'completion' }, '2026-05-01', '2026-05-02')).toBe('2026-05-09');
    expect(nextOccurrenceIso({ freq: 'monthly', interval: 1, basis: 'completion' }, '2026-05-01', '2026-05-02')).toBe('2026-06-02');

    const blocks = calendarEventsToBlocks([
      { id: 'e1', calendarId: 'primary', summary: 'إجازة', description: '', start: '2026-05-01', end: '2026-05-04', isAllDay: true },
    ], '2026-05-02', 'Africa/Cairo');
    expect(blocks).toHaveLength(1);

    expect(engineStatus({ online: true, checking: false, connected: false, status: 'degraded' }).tone).toBe('busy');
    expect(engineStatus({ online: true, checking: false, connected: false, status: 'no_key' }).tone).toBe('off');
  });
});
