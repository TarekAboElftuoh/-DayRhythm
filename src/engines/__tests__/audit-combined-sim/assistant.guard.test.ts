/** The assistant's schedule guard must judge the same day the app shows: place, fasting, sleep and clock. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LifeProfile, PendingProposal, TravelState } from '../../../types/dayrhythm';
import { sanitizeLifeProfile, sanitizeTravelState } from '../../../app/sanitizers';
import { createGuardDayContext } from '../../../services/geminiSanitizer/guardDayContext';
import { validateGeminiScheduleProposal } from '../../../services/geminiSanitizer/validateScheduleProposal';
import { finalizeChatStreamResult } from '../../../services/gemini/chatStreamFinalize';
import type { ChatRequestPayload } from '../../../services/gemini/config';
import { buildLockedIntervalsAndBlocks, findLockedCollision } from '../../rhythm/timelineIntervals';
import { sleepNightOf } from '../../rhythm/sleepHabitWindow';
import { liveDay } from './live.test-helpers';
import { CITIES, hhmm } from './world.test-helpers';

const { cairo, london } = CITIES;
const homeProfile = (patch: Partial<LifeProfile> = {}) => sanitizeLifeProfile({
  currentTimeZone: cairo.timeZone!, currentLat: cairo.lat, currentLng: cairo.lng, currentCityName: 'القاهرة', ...patch,
});
const inLondon = sanitizeTravelState({ active: true, location: london, returnDate: '2026-04-10' } as Partial<TravelState>);
const event = (dateIso: string, startTime24: string, title = 'لقاء'): PendingProposal => ({
  id: 'p', summaryAr: '', actions: [{ operation: 'create', title, dateIso, startTime24, durationMinutes: 20 }],
} as unknown as PendingProposal);
const adhan = (day: { prayers: Array<{ id: string; adhanMinutes: number }> }, id: string) => day.prayers.find((p) => p.id === id)!.adhanMinutes;

afterEach(() => { vi.unstubAllGlobals(); });
const decide = (decisions: Record<string, string>) => vi.stubGlobal('localStorage', {
  getItem: (key: string) => (/special_fast/.test(key) ? JSON.stringify(decisions) : null), setItem: () => {}, removeItem: () => {},
});

describe('the assistant judges the day the app shows', () => {
  it('uses the trip city during the trip and home from the return date', () => {
    const lifeProfile = homeProfile();
    const { forDate } = createGuardDayContext({ lifeProfile, travelState: inLondon, todayIso: '2026-03-31', timeZone: london.timeZone });
    const away = liveDay({ iso: '2026-04-02', location: london, timeZone: london.timeZone!, profile: lifeProfile });
    const back = liveDay({ iso: '2026-04-10', location: cairo, timeZone: cairo.timeZone!, profile: lifeProfile });
    expect(adhan(forDate('2026-04-02'), 'maghrib')).toBe(adhan(away, 'maghrib'));
    expect(adhan(forDate('2026-04-10'), 'maghrib')).toBe(adhan(back, 'maghrib'));
  });

  it('the finished chat passes the live day: a manual fast and a trip both count', () => {
    const profile = homeProfile();
    const iso = '2026-03-31';
    const live = liveDay({ iso, location: london, timeZone: london.timeZone!, profile, fastingOverride: 'fasting' });
    const run = (startTime24: string, title = 'لقاء') => {
      let kept: PendingProposal | undefined;
      finalizeChatStreamResult({
        fullText: '', startedAt: 0, memoriesAppliedCount: 0, activeModelUsed: 'x', usedReadTools: false,
        collectedFnCalls: [{ name: 'propose_calendar_actions', args: { actions: [{ operation: 'create', title, dateIso: iso, startTime24, durationMinutes: 20 }] } }],
        payload: {
          message: 'x', settingsSnapshot: { lifeProfile: profile, travelState: inLondon },
          localReadState: { calendarEvents: [], day: { dateIso: iso, timeZone: london.timeZone, location: london, plan: live.plan, prayers: live.prayers } },
        } as unknown as ChatRequestPayload,
        handlers: { onDone: (r: { pendingProposal?: PendingProposal }) => { kept = r.pendingProposal; } } as never,
      });
      return Boolean(kept);
    };
    expect(run('18:15')).toBe(true); // Cairo's Maghrib, an ordinary minute in London
    expect(run(hhmm(adhan(live, 'maghrib') + 2))).toBe(false);
    expect(run(hhmm(live.plan.todaySuhoorStartMin! + 5))).toBe(false);
    // Heavy study two hours before iftar is refused only because of today's manual fast.
    expect(run(hhmm(adhan(live, 'maghrib') - 90), 'مذاكرة')).toBe(false);
  });

  it('honours the answers to Arafah and a Ramadan day off', () => {
    decide({ '2026-05-26': 'fasting', '2026-03-03': 'normal' });
    const { forDate } = createGuardDayContext({ lifeProfile: homeProfile(), todayIso: '2026-01-01' });
    expect(forDate('2026-05-26').plan.isFastingToday).toBe(true);
    expect(forDate('2026-03-03').plan.isFastingToday).toBe(false);
  });

  it('protects the hours really slept when bedtime is after midnight', () => {
    const lifeProfile = homeProfile({ workEnabled: true, workStart24: '16:00', workEnd24: '00:30', workDays: [0, 1, 2, 3, 4] });
    for (const iso of ['2026-01-03', '2026-01-04', '2026-01-08', '2026-01-09']) {
      const { plan, prayers } = liveDay({ iso, location: cairo, timeZone: cairo.timeZone!, profile: lifeProfile });
      const night = sleepNightOf(plan);
      for (let min = 0; min < 1420; min += 20) {
        const { violations } = validateGeminiScheduleProposal(event(iso, hhmm(min)), { lifeProfile, plan, prayers, todayIso: iso, freeWindows: [] });
        const asleep = (min + 20 > night.morningStartMin && min < night.dawnMin) || min + 20 > night.tonightMin;
        if (!violations.some((v) => v.kind === 'prayer')) expect(violations.some((v) => v.kind === 'sleep'), `${iso} ${hhmm(min)}`).toBe(asleep);
      }
    }
  });

  it('accepts and refuses short tasks exactly like the grid', () => {
    const lifeProfile = homeProfile();
    const iso = '2026-01-14';
    const { plan, prayers, weekday } = liveDay({ iso, location: cairo, timeZone: cairo.timeZone!, profile: lifeProfile });
    const walls = buildLockedIntervalsAndBlocks(prayers, plan, lifeProfile, weekday).collisionIntervals;
    for (let min = 0; min < 1435; min += 5) {
      const proposal = { id: 'p', summaryAr: '', actions: [], taskActions: [{ operation: 'create', title: 'شراء خبز', scheduledDate: iso, scheduledTime: hhmm(min), durationMin: 5 }] } as unknown as PendingProposal;
      const { allowed } = validateGeminiScheduleProposal(proposal, { lifeProfile, plan, prayers, todayIso: iso, freeWindows: [] });
      expect(allowed, hhmm(min)).toBe(!findLockedCollision(min, min + 5, walls));
    }
  });
});
