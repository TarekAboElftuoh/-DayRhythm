import React, { useState } from 'react';
import type { DayTask } from '../../types/rhythm/dayTask';
import type { DashboardController } from '../dashboard/useDashboardController';
import { schedulePatch } from '../dashboard/dayTaskModel';
import { getDateIsoInTimeZone } from '../../engines/prayer/formatting';
import { CapacityPill } from './CapacityPill';
import { IshaRecapCard } from './IshaRecapCard';
import { MorningCarryCard, type CarryChoice } from './MorningCarryCard';
import { capacityCeilingHours, plannedMinutes } from './dailyCapacity';
import {
  ARCHIVE_LIST, carriedTasks, daySummary, loadDismissals, saveDismissals, visibleRitual, type RitualKind,
} from './ritualWindow';

export type RitualsModel = Pick<DashboardController,
  'dayTasks' | 'prayers' | 'prayersReady' | 'dailyRhythmPlan' | 'nowMinutes' | 'todayCairoIso' | 'tomorrowCairoIso'
  | 'activeTimeZone' | 'habits' | 'displayedCupsLogged' | 'scheduledTargetCups' | 'todayPlaced' | 'lifeProfile' | 'showToast'>;

/** Dashboard bookends + capacity line. Renders nothing at all when there is nothing to show. */
export const DashboardRituals: React.FC<{ d: RitualsModel }> = ({ d }) => {
  const [dismissed, setDismissed] = useState(loadDismissals);
  const todayIso = d.todayCairoIso;
  const carried = carriedTasks(d.dayTasks.tasks, todayIso);
  const ritual = d.prayersReady === false ? null : visibleRitual({
    nowMin: d.nowMinutes, dayStartMin: d.dailyRhythmPlan.dayStartMin, prayers: d.prayers,
    todayIso, carriedCount: carried.length, dismissed,
  });
  const ceiling = d.lifeProfile.hideDailyCapacity ? null : capacityCeilingHours(d.lifeProfile.dailyCapacityHours);

  const dismiss = (kind: RitualKind) => {
    const next = { ...dismissed, [kind]: todayIso };
    setDismissed(next);
    saveDismissals(next);
  };

  const triage = (task: DayTask, choice: CarryChoice) => {
    if (choice === 'today') d.dayTasks.patch(task.id, schedulePatch(todayIso, task.scheduledTime));
    else if (choice === 'defer') d.dayTasks.patch(task.id, schedulePatch(d.tomorrowCairoIso, task.scheduledTime));
    else {
      d.dayTasks.patch(task.id, { ...schedulePatch(), listId: ARCHIVE_LIST });
      d.showToast?.(`نُقلت المهمة إلى قائمة «${ARCHIVE_LIST}» في المهام`, 'info');
    }
  };

  const fajr = d.dailyRhythmPlan.tomorrowPrayers?.find((p) => p.id === 'fajr') ?? d.prayers.find((p) => p.id === 'fajr');

  return (
    <>
      {ritual === 'morning' && <MorningCarryCard tasks={carried} onChoose={triage} onDismiss={() => dismiss('morning')} />}
      {ritual === 'night' && (
        <IshaRecapCard
          summary={daySummary(d.dayTasks.tasks, d.habits ?? [], todayIso, (ms) => getDateIsoInTimeZone(d.activeTimeZone, new Date(ms)))}
          cups={d.displayedCupsLogged}
          targetCups={d.scheduledTargetCups}
          fajrMin={fajr?.adhanMinutes}
          onDismiss={() => dismiss('night')}
        />
      )}
      {ceiling !== null && (
        <CapacityPill plannedMin={plannedMinutes(d.todayPlaced, d.dayTasks.tasks, todayIso)} ceilingHours={ceiling} />
      )}
    </>
  );
};
