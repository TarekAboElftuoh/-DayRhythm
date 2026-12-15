import { describe, expect, it } from 'vitest';
import { DEFAULT_LIFE_PROFILE } from '../engines/lifeRhythmEngine';
import { calculateEgyptianPrayerTimes, HOME_LOCATION } from '../engines/prayerEngine';
import { DEFAULT_SUNLIGHT_SETTINGS } from '../types/dayrhythm';
import { sanitizeTravelState } from './sanitizers';
import { buildBaseLiveBlocks, type UseBaseLiveBlocksParams } from './useBaseLiveBlocks';

const signedOut: UseBaseLiveBlocksParams = {
  includePrayerAnchors: true,
  prayers: calculateEgyptianPrayerTimes(HOME_LOCATION, new Date('2026-06-15T12:00:00Z')),
  todayCairoIso: '2026-06-15',
  needsAuth: true,
  calendarEvents: [],
  completedOverrides: {},
  useOfflineDemo: false,
  offlineBlocks: [],
  lifeProfile: DEFAULT_LIFE_PROFILE,
  activeTimeZone: 'Africa/Cairo',
  sunlightSettings: DEFAULT_SUNLIGHT_SETTINGS,
  sunlightSessions: [],
  travelState: sanitizeTravelState(null),
  lowEnergyActive: false,
};

const prayerIds = (p: UseBaseLiveBlocksParams) =>
  buildBaseLiveBlocks(p).map((b) => b.id).filter((id) => id.startsWith('prayer_'));

describe('signed-out, non-demo timeline', () => {
  it('keeps the computed prayer anchors', () => {
    expect(prayerIds(signedOut)).toEqual(['prayer_fajr', 'prayer_dhuhr', 'prayer_asr', 'prayer_maghrib', 'prayer_isha']);
  });

  it('honors the prayer anchor switch', () => {
    expect(prayerIds({ ...signedOut, includePrayerAnchors: false })).toEqual([]);
  });
});
