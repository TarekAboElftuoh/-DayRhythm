import type { DayTimelineModel } from '../../engines/rhythm/timelineTypes';

/**
 * Filters `systemTask` blocks from a timeline model when system tasks are hidden.
 * Returns the exact same `model` reference when `show` is true or no placed block is a system task.
 */
export function withSystemTasks(model: DayTimelineModel, show: boolean): DayTimelineModel {
  if (show || !model.placedBlocks.some((b) => b.systemTask)) return model;
  return { ...model, placedBlocks: model.placedBlocks.filter((b) => !b.systemTask) };
}
