import { describe, expect, it, vi } from 'vitest';
import { computeProfilePreviewPlan } from '../../../components/lifeProfile/computePreviewPlan';
import { getLiveSnapshotObject } from '../../../ai/liveSnapshot';
import '../../../ai/snapshotSlices';
import { buildProtectedAndFreeWindowsBlock } from '../../../services/gemini/chatPromptWindows';
import type { ChatRequestPayload } from '../../../services/gemini/config';
import { formatMinutes12h } from '../../prayerEngine';
import { setActiveTimeZone } from '../../prayer/activeTimeZone';
import { checkSmartScheduleConflict } from '../../rhythm/smartConflicts';
import { DEFAULT_LIFE_PROFILE } from '../../rhythm/constants';
import { buildDayContext, prayersForDay } from '../../rhythm/dayContext';
import { buildLifeProfileGeminiSummary } from '../../rhythm/geminiProfileSummary';
import { CAIRO, LONDON, RIYADH } from './fixtures.test-helpers';

const profile = { ...DEFAULT_LIFE_PROFILE, currentCityName: 'القاهرة', currentTimeZone: 'Africa/Cairo', currentLat: CAIRO.lat, currentLng: CAIRO.lng, fastingDays: [] };
const away = { active: true, location: { ...RIYADH, nameAr: 'الرياض' }, returnDate: '2027-03-01', durationMode: 'custom_date', deferredCategories: [] };
const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const snapshot = (iso: string, patch: object = {}) => getLiveSnapshotObject(
  { settingsSnapshot: { lifeProfile: profile, ...patch } } as unknown as ChatRequestPayload,
  { now: new Date(`${iso}T20:00:00Z`), todayIso: iso },
) as { location?: { city: string }; prayers?: { adhan: Record<string, string> }; fasting?: { today: boolean; tomorrow: boolean } };

describe('the assistant and the preview describe the place and day the user is in', () => {
  it('uses the trip city, zone and Saudi method while travelling', () => {
    const got = snapshot('2027-01-15', { travelState: away });
    expect(got.location?.city).toBe('الرياض');
    const real = prayersForDay(RIYADH, '2027-01-15', RIYADH.timeZone, 0);
    expect(got.prayers?.adhan.isha).toBe(hhmm(real[5].adhanMinutes));
    const block = buildProtectedAndFreeWindowsBlock({ settingsSnapshot: { lifeProfile: profile, travelState: away } } as unknown as ChatRequestPayload, '2027-01-15');
    const plan = buildDayContext({ iso: '2027-01-15', location: RIYADH, timeZone: 'Asia/Riyadh', profile }).plan;
    expect(block).toContain(formatMinutes12h(plan.bedtimeMin, 'ar'));
  });

  it('drops the trip once its return date has come', () => {
    expect(snapshot('2027-03-05', { travelState: away }).location?.city).toBe('القاهرة');
  });

  it('a clash suggestion counts "now" on the trip clock', () => {
    vi.useFakeTimers().setSystemTime(new Date('2027-01-15T11:00:00Z'));
    const { prayers, plan } = buildDayContext({ iso: '2027-01-15', location: CAIRO, timeZone: 'Africa/Cairo', profile });
    const suggested = (zone: string) => {
      setActiveTimeZone(zone);
      return checkSmartScheduleConflict({
        time24: '12:00', durationMinutes: 20, dateIso: '2027-01-15', prayers, plan, profile, occupiedBlocks: [],
      }).suggestedTime24!;
    };
    // 13:00 in Cairo is 20:00 in Tokyo: nothing earlier than that is still ahead there.
    expect(suggested('Africa/Cairo') < '20:00').toBe(true);
    expect(suggested('Asia/Tokyo') >= '20:00').toBe(true);
    setActiveTimeZone(undefined);
    vi.useRealTimers();
  });

  it('knows Ramadan and the user’s override without a plan in the payload', () => {
    expect(snapshot('2027-02-15').fasting).toEqual({ today: true, tomorrow: true });
    expect(snapshot('2027-02-15', { fastingOverride: 'normal' }).fasting).toEqual({ today: false, tomorrow: true });
  });

  it('reads the day at local noon, so the small hours before a clock change are not an hour off', () => {
    const now = new Date('2027-03-28T00:30:00Z');
    vi.useFakeTimers().setSystemTime(now);
    const noon = prayersForDay(LONDON, '2027-03-28', LONDON.timeZone, 0);
    const london = { ...profile, currentTimeZone: 'Europe/London', currentLat: LONDON.lat, currentLng: LONDON.lng };
    const got = getLiveSnapshotObject({ settingsSnapshot: { lifeProfile: london } } as unknown as ChatRequestPayload,
      { now, todayIso: '2027-03-28' }) as { prayers: { adhan: Record<string, string> } };
    expect(got.prayers.adhan.dhuhr).toBe(hhmm(noon[2].adhanMinutes));
    expect(computeProfilePreviewPlan(london, noon, { now }).sunriseMin).toBe(noon[1].adhanMinutes);
    vi.useRealTimers();
  });

  it('names the Sunnah nap in the summary when it is on', () => {
    const { plan } = buildDayContext({ iso: '2027-01-15', location: CAIRO, timeZone: 'Africa/Cairo', profile });
    expect(buildLifeProfileGeminiSummary({ ...profile, sunnahNapMin: 20 }, plan)).toContain('قيلولة السنة');
    expect(buildLifeProfileGeminiSummary({ ...profile, sunnahNapMin: 0 }, plan)).not.toContain('قيلولة السنة');
  });
});
