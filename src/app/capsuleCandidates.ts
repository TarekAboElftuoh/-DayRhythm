import type {
  DailyRhythmPlan,
  GoogleTaskItem,
  HydrationDayLog,
  LifeProfile,
  MedicationItem,
  PrayerTimeItem,
  ScheduleBlock,
  TravelState,
} from '../types/dayrhythm';
import type { ComputedSunlightSession } from '../engines/sunlightEngine';
import { formatMinutes12h } from '../engines/prayerEngine';
import { collectUpNextItems, isCalmDaySuppressedBlock, missingPrayerBlocks } from '../engines/rhythm/upNextCandidates';
import { blockKind, compareUpNext, rankUpNext, type UpNextKind } from '../engines/rhythm/upNextRank';
import { resolveBlockDisplayInfo } from '../services/api/blockDisplay';
import { extractTaskTimeMinutesForToday } from '../utils/appHelpers/misc';
import type { TimedDayTask } from '../engines/rhythm/dayTaskTimeline';

export interface UnifiedCapsuleCandidate {
  sourceKind: 'calendar' | 'water' | 'medication' | 'task' | 'habit';
  emoji: string;
  title: string;
  clockLabel: string;
  startSec: number;
  endSec: number;
  targetSec: number;
  isNow: boolean;
  durationSec: number;
}

export { isCalmDaySuppressedBlock };

/** Next block for Android's schedule line. */
export function findNextScheduleBlock(args: {
  liveBlocks: ScheduleBlock[];
  nowSecOfDay: number;
  calmDay: boolean;
  acknowledgedBlockIds: Set<string>;
  sunlightSessions: ComputedSunlightSession[];
  prayers: PrayerTimeItem[];
  lifeProfile: LifeProfile;
  todayCairoIso: string;
}): ScheduleBlock | null {
  let next: ScheduleBlock | null = null;
  const missing = missingPrayerBlocks(args.liveBlocks, args.prayers, args.lifeProfile, args.todayCairoIso);
  for (const block of [...args.liveBlocks, ...missing]) {
    if (block.completed || block.deleted || block.isAllDay || args.acknowledgedBlockIds.has(block.id)) continue;
    if (args.calmDay && isCalmDaySuppressedBlock(block)) continue;
    if (block.id.startsWith('sunlight_')) {
      const matchedSun = args.sunlightSessions.find((s) => `sunlight_${s.id}` === block.id);
      if (matchedSun?.isCloudBlocked) continue;
    }
    if (block.startMin * 60 <= args.nowSecOfDay) continue;
    if (!next || compareUpNext({ kind: blockKind(block), block }, { kind: blockKind(next), block: next }) < 0) next = block;
  }
  return next;
}

const SOURCE_KIND: Partial<Record<UpNextKind, UnifiedCapsuleCandidate['sourceKind']>> = {
  habit: 'habit', dose: 'medication', task: 'task', cup: 'water',
};

export function collectCapsuleCandidates(args: {
  activeTimeZone: string;
  nowSecOfDay: number;
  todayCairoIso: string;
  travelState: TravelState;
  liveBlocks: ScheduleBlock[];
  acknowledgedBlockIds: Set<string>;
  sunlightSessions: ComputedSunlightSession[];
  lifeProfile: LifeProfile;
  hydrationHistory: HydrationDayLog[];
  dailyRhythmPlan: DailyRhythmPlan;
  prayers: PrayerTimeItem[];
  medications: MedicationItem[];
  googleTasks: GoogleTaskItem[];
  dayTasks?: TimedDayTask[];
  habitBlocks?: ScheduleBlock[];
}): { candidates: UnifiedCapsuleCandidate[]; untimedTaskFallback: GoogleTaskItem | null; calmDay: boolean } {
  const { nowSecOfDay, todayCairoIso, travelState, lifeProfile, hydrationHistory, googleTasks, activeTimeZone } = args;
  const calmDay = lifeProfile.lowEnergyDateKey === todayCairoIso;
  const nowMin = Math.floor(nowSecOfDay / 60);

  const items = collectUpNextItems({
    ...args,
    nowMin,
    blocks: args.liveBlocks,
    cupsDone: hydrationHistory[hydrationHistory.length - 1]?.slots,
  });

  // Order comes from the shared "القادم" engine: main first, its second line next.
  const candidates = rankUpNext(items, nowMin).ordered.map(({ kind, block }): UnifiedCapsuleCandidate => {
    const sourceKind = SOURCE_KIND[kind] ?? 'calendar';
    const fromSchedule = kind === 'prayer' || kind === 'sun' || kind === 'event';
    const startSec = block.startMin * 60;
    const durationSec = block.durationMin === 0 ? 0 : Math.max(60, block.durationMin * 60);
    const isNow = durationSec > 0 && nowSecOfDay >= startSec;
    return {
      sourceKind,
      emoji: fromSchedule ? (block.emojiPair || '📅').split(' ')[0] || '📅' : block.emojiPair || '📌',
      title: fromSchedule ? resolveBlockDisplayInfo(block).title : block.categoryAr,
      clockLabel: formatMinutes12h(block.source === 'prayer' ? block.startMin + lifeProfile.adhanLeadMinutes : block.startMin, 'ar'),
      startSec,
      endSec: startSec + durationSec,
      targetSec: isNow ? startSec + durationSec : startSec,
      isNow,
      durationSec,
    };
  });

  const deferTasks = travelState.active && (travelState.deferredCategories?.includes('tasks') ?? false);
  const untimedTaskFallback = deferTasks || calmDay
    ? null
    : googleTasks.find((tk) => extractTaskTimeMinutesForToday(tk, todayCairoIso, activeTimeZone)?.hasExplicitTime === false) ?? null;

  return { candidates, untimedTaskFallback, calmDay };
}
