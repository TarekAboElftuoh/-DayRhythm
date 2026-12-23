import type { TaskRolloverMode } from '../types/rhythm/dayTask';
import { writeStorage } from './persistedSetter';

/** Rollover preference. The picker ships with the Phase 2 Tasks redesign. */
export const LS_ROLLOVER_MODE = 'dr.taskRolloverMode.v1';

export const isRolloverMode = (v: unknown): v is TaskRolloverMode =>
  v === 'tray' || v === 'keep_time' || v === 'unschedule';

export function loadRolloverMode(): TaskRolloverMode {
  try {
    const raw = localStorage.getItem(LS_ROLLOVER_MODE);
    return raw === 'keep_time' || raw === 'unschedule' ? raw : 'tray';
  } catch {
    return 'tray';
  }
}

/** Call from an explicit user choice only. */
export const saveRolloverMode = (mode: TaskRolloverMode): void => writeStorage(LS_ROLLOVER_MODE, mode);
