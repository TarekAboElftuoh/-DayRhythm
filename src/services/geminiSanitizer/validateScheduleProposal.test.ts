import { describe, expect, it } from 'vitest';
import { DEFAULT_LIFE_PROFILE } from '../../engines/lifeRhythmEngine';
import { prayersForDay } from '../../engines/rhythm/dayContext';
import type { PendingProposal } from '../../types/dayrhythm';
import { validateGeminiScheduleProposal } from './validateScheduleProposal';

const dateIso = '2027-06-20';
const timeZone = 'Africa/Cairo';
const lifeProfile = DEFAULT_LIFE_PROFILE;
const location = {
  id: 'test',
  nameAr: lifeProfile.currentCityName,
  nameEn: lifeProfile.currentCityName,
  lat: lifeProfile.currentLat,
  lng: lifeProfile.currentLng,
  tzOffsetHours: 2,
  timeZone,
};
const prayersOn = (date: string) => prayersForDay(location, date, timeZone, lifeProfile.adhanLeadMinutes);
const maghrib = prayersOn(dateIso).find((prayer) => prayer.id === 'maghrib')!.adhanMinutes;
const time24 = [Math.floor(maghrib / 60), maghrib % 60].map((part) => String(part).padStart(2, '0')).join(':');
const event = {
  operation: 'create',
  title: 'موعد',
  dateIso,
  startTime24: time24,
  durationMinutes: 15,
} satisfies PendingProposal['actions'][number];
const proposal = { summaryAr: 'جدولة موعد', status: 'pending', actions: [event] } satisfies PendingProposal;

describe('Gemini schedule guard dates', () => {
  it.each(['2026-12-23', '2027-12-23'])('blocks June Maghrib with a current date of %s', (todayIso) => {
    const context = { todayIso, timeZone, lifeProfile, prayers: prayersOn(todayIso), nowMinutes: 600 };
    expect(validateGeminiScheduleProposal({
      ...proposal,
      actions: [{ ...event, dateIso: todayIso }],
    }, context).allowed).toBe(true);

    const result = validateGeminiScheduleProposal(proposal, context);
    expect(result.allowed).toBe(false);
    expect(result.filteredProposal).toBeUndefined();
    expect(result.violations).toEqual([expect.objectContaining({
      kind: 'prayer', reasonAr: expect.stringContaining('المغرب'),
    })]);
  });

  it('uses a timed task’s scheduled date in a mixed-day proposal', () => {
    const todayIso = '2026-12-23';
    const todayEvent = { ...event, dateIso: todayIso };
    const result = validateGeminiScheduleProposal({
      ...proposal,
      actions: [todayEvent],
      taskActions: [{
        operation: 'create', title: 'مهمة', scheduledDate: dateIso, scheduledTime: time24, durationMin: 15,
      }],
    }, { todayIso, timeZone, lifeProfile, prayers: prayersOn(todayIso), nowMinutes: 600 });
    expect(result.violations).toEqual([expect.objectContaining({
      kind: 'prayer', reasonAr: expect.stringContaining('المغرب'),
    })]);
    expect(result.filteredProposal?.actions).toEqual([todayEvent]);
    expect(result.filteredProposal?.taskActions).toBeUndefined();
  });
});
