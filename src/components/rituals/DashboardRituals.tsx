import React, { useState } from 'react';
import type { DayTask } from '../../types/rhythm/dayTask';
import type { DashboardController } from '../dashboard/useDashboardController';
import { schedulePatch } from '../dashboard/dayTaskModel';
import { MorningCarryCard, type CarryChoice } from './MorningCarryCard';
import {
  ARCHIVE_LIST, carriedTasks, loadDismissals, saveDismissals, visibleRitual,
} from './ritualWindow';
import { tr } from '../../engines/i18nLive';

export type RitualsModel = Pick<DashboardController,
  'prayers' | 'prayersReady' | 'nowMinutes' | 'todayCairoIso' | 'tomorrowCairoIso' | 'showToast'> & {
  dayTasks: Pick<DashboardController['dayTasks'], 'tasks' | 'patch'>;
  dailyRhythmPlan: Pick<DashboardController['dailyRhythmPlan'], 'dayStartMin'>;
};

/** Morning triage for open tasks carried over from yesterday. */
export const DashboardRituals: React.FC<{ d: RitualsModel }> = ({ d }) => {
  const [dismissed, setDismissed] = useState(loadDismissals);
  const todayIso = d.todayCairoIso;
  const carried = carriedTasks(d.dayTasks.tasks, todayIso);
  const ritual = d.prayersReady === false ? null : visibleRitual({
    nowMin: d.nowMinutes, dayStartMin: d.dailyRhythmPlan.dayStartMin, prayers: d.prayers,
    todayIso, carriedCount: carried.length, dismissed,
  });

  if (ritual !== 'morning') return null;

  const dismiss = () => {
    const next = { ...dismissed, morning: todayIso };
    setDismissed(next);
    saveDismissals(next);
  };

  const triage = (task: DayTask, choice: CarryChoice) => {
    if (choice === 'today') d.dayTasks.patch(task.id, schedulePatch(todayIso, task.scheduledTime));
    else if (choice === 'defer') d.dayTasks.patch(task.id, schedulePatch(d.tomorrowCairoIso, task.scheduledTime));
    else {
      d.dayTasks.patch(task.id, { ...schedulePatch(), listId: ARCHIVE_LIST });
      d.showToast?.(tr(`نُقلت المهمة إلى قائمة «${ARCHIVE_LIST}» في المهام`, `Task moved to the “${ARCHIVE_LIST}” list in Tasks`), 'info');
    }
  };

  return <MorningCarryCard tasks={carried} onChoose={triage} onDismiss={dismiss} />;
};
