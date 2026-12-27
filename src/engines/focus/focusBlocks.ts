import type {
  ActiveSanctuaryState,
  FocusBlockResult,
  ResolvedHabitPlacement,
  ScheduleBlock,
} from '../../types/dayrhythm';
import type { TimedDayTask } from '../rhythm/dayTaskTimeline';
import { resolveBlockDisplayInfo, splitLeadingEmoji } from '../../services/api/blockDisplay';

export type FocusBlockKind = 'event' | 'task' | 'habit';

export interface FocusBlockOption {
  blockId: string;
  dateKey: string;
  kind: FocusBlockKind;
  title: string;
  emoji: string;
  startMin: number;
  durationMin: number;
  completed: boolean;
  autoStart: boolean;
  result?: FocusBlockResult;
}

export const MIN_FOCUS_BLOCK_MIN = 40;

/** Blocks worth a Pomodoro. `keepId` keeps a running session's block listed even when it is short. */
export function selectFocusPickerBlocks(
  blocks: readonly FocusBlockOption[],
  keepId?: string | null
): FocusBlockOption[] {
  return blocks.filter((b) => b.durationMin >= MIN_FOCUS_BLOCK_MIN || b.blockId === keepId);
}

export function focusResultKey(dateKey: string, blockId: string): string {
  return `${dateKey}:${blockId}`;
}

export interface CollectTodayFocusBlocksParams {
  dateKey: string;
  liveBlocks: readonly ScheduleBlock[];
  timedDayTasks?: readonly TimedDayTask[];
  resolvedHabits?: readonly ResolvedHabitPlacement[];
  autoStartFocusBlockIds?: readonly string[];
  focusBlockResults?: Readonly<Record<string, FocusBlockResult>>;
}

export function collectTodayFocusBlocks(params: CollectTodayFocusBlocksParams): FocusBlockOption[] {
  const { dateKey, liveBlocks, timedDayTasks, resolvedHabits, autoStartFocusBlockIds, focusBlockResults } = params;
  const autoSet = new Set(autoStartFocusBlockIds ?? []);
  const byId = new Map<string, FocusBlockOption>();

  for (const b of liveBlocks) {
    if (b.deleted || b.isAnchor || b.source === 'prayer' || b.isAllDay || b.durationMin <= 0) continue;
    const display = resolveBlockDisplayInfo(b);
    const title = (display.title || b.categoryAr || '').trim();
    if (!title) continue;
    byId.set(b.id, {
      blockId: b.id,
      dateKey,
      kind: 'event',
      title,
      emoji: display.emojiOnly || b.emojiPair || '📅',
      startMin: b.startMin,
      durationMin: Math.max(5, Math.round(b.durationMin)),
      completed: Boolean(b.completed),
      autoStart: autoSet.has(b.id),
      result: focusBlockResults?.[focusResultKey(dateKey, b.id)],
    });
  }

  for (const t of timedDayTasks ?? []) {
    const title = t.title.trim();
    if (!t.id || !title) continue;
    const blockId = `daytask_${t.id}`;
    if (byId.has(blockId)) continue;
    byId.set(blockId, {
      blockId,
      dateKey,
      kind: 'task',
      title,
      emoji: t.emoji || '☑️',
      startMin: t.startMin,
      durationMin: Math.max(5, Math.round(t.durationMin ?? 25)),
      completed: Boolean(t.completed),
      autoStart: autoSet.has(blockId),
      result: focusBlockResults?.[focusResultKey(dateKey, blockId)],
    });
  }

  for (const r of resolvedHabits ?? []) {
    if (!r.dueToday || !r.slot || r.habit.status !== 'active' || r.habit.reminderOnly) continue;
    const blockId = `habit_${r.habit.id}`;
    if (byId.has(blockId)) continue;
    const { emoji, cleanTitle } = splitLeadingEmoji(r.habit.title);
    const title = (cleanTitle || r.habit.title).trim();
    if (!title) continue;
    const durationMin = Math.max(5, Math.round(r.slot.endMin - r.slot.startMin));
    byId.set(blockId, {
      blockId,
      dateKey,
      kind: 'habit',
      title,
      emoji: emoji || '🔁',
      startMin: r.slot.startMin,
      durationMin,
      completed: Boolean(r.completedToday || r.habit.completedDates.includes(dateKey)),
      autoStart: autoSet.has(blockId),
      result: focusBlockResults?.[focusResultKey(dateKey, blockId)],
    });
  }

  return Array.from(byId.values()).sort((a, b) => a.startMin - b.startMin || a.title.localeCompare(b.title));
}

export interface AutoStartCandidateParams {
  blocks: readonly FocusBlockOption[];
  nowMin: number;
  activeSanctuaryType: ActiveSanctuaryState['type'];
  isRunning: boolean;
  alreadyTriggeredKeys: ReadonlySet<string>;
}

/**
 * Returns the first auto-start-marked block whose scheduled start window is active right now,
 * unless focus is already running or a prayer/sleep sanctuary is active.
 */
export function findAutoStartCandidate(params: AutoStartCandidateParams): FocusBlockOption | null {
  const { blocks, nowMin, activeSanctuaryType, isRunning, alreadyTriggeredKeys } = params;
  if (isRunning) return null;
  if (activeSanctuaryType === 'prayer' || activeSanctuaryType === 'sleep') return null;

  for (const block of blocks) {
    if (!block.autoStart || block.completed || block.result) continue;
    const key = focusResultKey(block.dateKey, block.blockId);
    if (alreadyTriggeredKeys.has(key)) continue;
    const triggerWindowMin = Math.min(5, Math.max(1, block.durationMin));
    if (nowMin >= block.startMin && nowMin < block.startMin + triggerWindowMin) {
      return block;
    }
  }
  return null;
}
