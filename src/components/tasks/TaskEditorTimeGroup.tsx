import React from 'react';
import type { AnchorLike } from '../../engines/rhythm/dayTaskTimeline';
import type { DayTask } from '../../types/rhythm/dayTask';
import { schedulePatch } from '../dashboard/dayTaskModel';
import { AnyDateRow } from './ComposerPills';
import { DurationPicker } from './DurationPicker';
import { RecurrencePicker } from './RecurrencePicker';
import { TimeScrubTrack } from './ScrubTracks';
import { EditorSection } from './TaskEditorHeader';
import type { BusySpan } from './taskScrub';

/** When: date, time, duration and recurrence. */
export const TaskEditorTimeGroup: React.FC<{
  task: DayTask;
  dates: string[];
  todayIso: string;
  patch: (changes: Partial<DayTask>) => void;
  anchors?: AnchorLike[];
  busy?: BusySpan[];
}> = ({ task, dates, todayIso, patch, anchors, busy }) => {
  const date = task.scheduledDate ?? '';
  return (
    <div className="space-y-3 rounded-2xl border border-white/10 bg-[#18181B] p-3">
      <EditorSection label="موعد التنفيذ">
        <AnyDateRow id={`edit-${task.id}`} dates={dates} value={date} todayIso={todayIso} onChange={(iso) => patch(schedulePatch(iso, iso ? task.scheduledTime : undefined))} />
        <TimeScrubTrack
          anchors={anchors}
          busy={!date || date === todayIso ? busy?.filter((b) => b.id !== task.id) : undefined}
          value={task.scheduledTime ?? ''}
          onChange={(t) => patch(schedulePatch(date || (t ? todayIso : undefined), t))}
        />
      </EditorSection>
      <EditorSection label="المدة">
        <DurationPicker value={task.durationMin} onChange={(durationMin) => patch({ durationMin })} />
      </EditorSection>
      <EditorSection label="التكرار">
        <RecurrencePicker value={task.recurrence} onChange={(recurrence) => patch({ recurrence })} anchorIso={task.dueDate ?? (date || todayIso)} todayIso={todayIso} />
      </EditorSection>
    </div>
  );
};
