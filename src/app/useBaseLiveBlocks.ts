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
import { FRIDAY_WEEKDAY, resolvePrayerWindows, weekdayOfIso } from '../engines/prayer/prayerWindows';

export interface UseBaseLiveBlocksParams {
  reflowedBlocksOverride: ScheduleBlock[] | null;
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
}

export function useBaseLiveBlocks(p: UseBaseLiveBlocksParams): ScheduleBlock[] {
  return useMemo(() => {
    if (p.reflowedBlocksOverride) {
      return p.reflowedBlocksOverride.map((b) => ({
        ...b,
        completed: p.completedOverrides[b.id] ?? b.completed,
      }));
    }

    let todaysGoogleBlocks: ScheduleBlock[] = [];
    if (!p.needsAuth) {
      todaysGoogleBlocks = calendarEventsToBlocks(p.calendarEvents, p.todayCairoIso, p.activeTimeZone).map((b) => ({
        ...b,
        completed: p.completedOverrides[b.id] ?? false,
        reflowStatus:
          p.travelState.active && !b.emojiPair.includes('🕌') && p.travelState.deferredCategories?.includes('calendar')
            ? 'postponed_travel'
            : undefined,
      }));
    }

    const weekday = weekdayOfIso(p.todayCairoIso);
    const prayerAnchors: ScheduleBlock[] = p.includePrayerAnchors
      ? resolvePrayerWindows(p.prayers, p.lifeProfile, weekday)
          .filter(
            ({ prayer: pr }) =>
              !todaysGoogleBlocks.some(
                (gb) =>
                  Math.abs(gb.startMin - pr.alarmMinutes) <= 10 ||
                  Math.abs(gb.startMin - pr.adhanMinutes) <= 10 ||
                  (gb.emojiPair.includes('🕌') && Math.abs(gb.startMin - pr.alarmMinutes) <= 25)
              )
          )
          .map(({ prayer: pr, endMin }) => ({
            id: `prayer_${pr.id}`,
            emojiPair: pr.emojiPair,
            categoryAr:
              p.lifeProfile.adhanLeadMinutes > 0
                ? `أذان -${p.lifeProfile.adhanLeadMinutes} د · ${pr.nameAr}`
                : `أذان ${pr.nameAr}`,
            categoryEn:
              p.lifeProfile.adhanLeadMinutes > 0
                ? `-${p.lifeProfile.adhanLeadMinutes}m Adhan · ${pr.nameEn}`
                : `Adhan · ${pr.nameEn}`,
            startMin: pr.alarmMinutes,
            durationMin: endMin - pr.alarmMinutes,
            minDurationMin: endMin - pr.alarmMinutes,
            isAnchor: true,
            isFridayRitual: weekday === FRIDAY_WEEKDAY && pr.id === 'dhuhr',
            travelGroup: 'ANCHOR' as const,
            canShiftEvening: false,
            completed: p.completedOverrides[`prayer_${pr.id}`] ?? false,
            deleted: false,
            dateIso: p.todayCairoIso,
            source: 'prayer' as const,
          }))
      : [];

    const sunlightDeferredByTravel = p.travelState.active && (p.travelState.deferredCategories?.includes('sunlight') ?? false);
    const sunlightBlocks: ScheduleBlock[] =
      p.sunlightSettings.enabled && !sunlightDeferredByTravel
        ? p.sunlightSessions
            .filter((s) => s.enabled)
            .map((s) => ({
              id: `sunlight_${s.id}`,
              emojiPair: s.emoji,
              categoryAr: s.labelAr,
              categoryEn: s.id,
              startMin: s.startMinutes,
              durationMin: s.durationMinutes,
              minDurationMin: s.durationMinutes,
              isAnchor: true,
              travelGroup: 'ANCHOR' as const,
              canShiftEvening: false,
              completed: false,
              deleted: false,
              dateIso: p.todayCairoIso,
              description: s.isCloudBlocked ? s.cloudNoteAr ?? '☁️ غيوم كثيفة — لا توجد أشعة الآن' : s.descAr,
              source: 'offline' as const,
            }))
        : [];

    if (!p.needsAuth) {
      return [...todaysGoogleBlocks, ...prayerAnchors, ...sunlightBlocks].sort((a, b) => a.startMin - b.startMin);
    }

    if (p.useOfflineDemo) {
      return [
        ...p.offlineBlocks.map((b) => ({ ...b, completed: p.completedOverrides[b.id] ?? b.completed, source: b.source ?? 'offline' })),
        ...sunlightBlocks,
      ].sort((a, b) => a.startMin - b.startMin);
    }

    return sunlightBlocks;
  }, [
    p.reflowedBlocksOverride, p.includePrayerAnchors, p.prayers, p.todayCairoIso,
    p.needsAuth, p.calendarEvents, p.completedOverrides, p.useOfflineDemo, p.offlineBlocks,
    p.lifeProfile, p.activeTimeZone, p.sunlightSettings.enabled, p.sunlightSessions,
    p.travelState.active, p.travelState.deferredCategories,
  ]);
}
