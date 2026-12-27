import { useMemo } from 'react';
import type {
  GoogleCalendarEventItem,
  LifeProfile,
  ScheduleBlock,
  SunlightSettings,
  TravelState,
} from '../types/dayrhythm';
import type { ComputedSunlightSession } from '../engines/sunlightEngine';
import type { PrayerTimeEntry } from './buildExactAlarms';
import { calendarEventsToBlocks } from '../engines/rhythm/calendarEventBlocks';
import { buildSunlightTimelineBlocks } from '../engines/sunlight/sunlightTimelineBlocks';
import { isDoneOn } from '../utils/completedStore';
import { buildPrayerBlocks } from '../engines/rhythm/upNextCandidates';

export interface UseBaseLiveBlocksParams {
  includePrayerAnchors: boolean;
  prayers: PrayerTimeEntry[];
  todayCairoIso: string;
  needsAuth: boolean;
  calendarEvents: GoogleCalendarEventItem[];
  completedOverrides: Record<string, boolean>;
  useOfflineDemo: boolean;
  offlineBlocks: ScheduleBlock[];
  lifeProfile: LifeProfile;
  activeTimeZone: string;
  sunlightSettings: SunlightSettings;
  sunlightSessions: ComputedSunlightSession[];
  travelState: TravelState;
  lowEnergyActive: boolean;
}

function alignDemoPrayer(block: ScheduleBlock, prayers: readonly PrayerTimeEntry[]): ScheduleBlock {
  if (!block.id.startsWith('prayer_')) return block;
  const friday = block.id === 'prayer_jumuah';
  const id = friday ? 'dhuhr' : block.id.slice('prayer_'.length);
  const prayer = prayers.find((entry) => entry.id === id);
  if (!prayer) return block;
  const lead = prayer.adhanMinutes - prayer.alarmMinutes;
  return {
    ...block,
    startMin: prayer.alarmMinutes,
    categoryAr: friday ? block.categoryAr
      : lead > 0 ? `أذان -${lead} د · ${prayer.nameAr}` : `أذان ${prayer.nameAr}`,
  };
}

export function buildBaseLiveBlocks(p: UseBaseLiveBlocksParams): ScheduleBlock[] {
  let todaysGoogleBlocks: ScheduleBlock[] = [];
  if (!p.needsAuth) {
    todaysGoogleBlocks = calendarEventsToBlocks(p.calendarEvents, p.todayCairoIso, p.activeTimeZone).map((b) => ({
      ...b,
      completed: isDoneOn(p.completedOverrides, p.todayCairoIso, b.id) ?? false,
      reflowStatus:
        p.travelState.active && !b.emojiPair.includes('🕌') && p.travelState.deferredCategories?.includes('calendar')
          ? 'postponed_travel'
          : undefined,
    }));
  }

  const prayerAnchors: ScheduleBlock[] = p.includePrayerAnchors
    ? buildPrayerBlocks({
        prayers: p.prayers, profile: p.lifeProfile, dateIso: p.todayCairoIso,
        googleBlocks: todaysGoogleBlocks, completedOverrides: p.completedOverrides,
      })
    : [];

  const sunlightBlocks = buildSunlightTimelineBlocks(
    p.sunlightSessions,
    {
      enabled: p.sunlightSettings.enabled,
      deferredByTravel: p.travelState.active && (p.travelState.deferredCategories?.includes('sunlight') ?? false),
      quietDay: p.lowEnergyActive,
    },
    p.todayCairoIso
  );

  if (!p.needsAuth) {
    return [...todaysGoogleBlocks, ...prayerAnchors, ...sunlightBlocks].sort((a, b) => a.startMin - b.startMin);
  }

  if (p.useOfflineDemo) {
    return [
      ...p.offlineBlocks.map((b) => ({
        ...alignDemoPrayer(b, p.prayers),
        completed: isDoneOn(p.completedOverrides, p.todayCairoIso, b.id) ?? b.completed,
        source: b.source ?? 'offline',
      })),
      ...sunlightBlocks,
    ].sort((a, b) => a.startMin - b.startMin);
  }

  return [...prayerAnchors, ...sunlightBlocks].sort((a, b) => a.startMin - b.startMin);
}

export function useBaseLiveBlocks(p: UseBaseLiveBlocksParams): ScheduleBlock[] {
  return useMemo(() => buildBaseLiveBlocks(p), [
    p.includePrayerAnchors, p.prayers, p.todayCairoIso,
    p.needsAuth, p.calendarEvents, p.completedOverrides, p.useOfflineDemo, p.offlineBlocks,
    p.lifeProfile, p.activeTimeZone, p.sunlightSettings.enabled, p.sunlightSessions,
    p.travelState.active, p.travelState.deferredCategories, p.lowEnergyActive,
  ]);
}
