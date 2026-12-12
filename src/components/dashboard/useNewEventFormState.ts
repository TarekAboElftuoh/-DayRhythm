import { useMemo, useState } from 'react';
import type { DailyRhythmPlan, LifeProfile, PrayerTimeItem, ScheduleBlock } from '../../types/dayrhythm';
import { getDateIsoInTimeZone } from '../../engines/prayerEngine';
import { evaluateEventSlotConflict } from '../../engines/rhythm/occupiedSchedule';
import { isBlockingAnchor, type DayTimelineLockedBlock, type DayTimelinePlacedItem } from '../../engines/rhythm/timelineTypes';
import type { BuildTomorrowTimelineInput } from '../../engines/rhythm/tomorrowTimeline';
import { loadSpecialFastDecisions } from '../../utils/specialFastDecisions';
import { toSpans } from '../timeline/TimeScrubber';

export function to24hFrom12h(hour12: number, minute: string, period: 'AM' | 'PM'): string {
  let h24 = hour12 % 12;
  if (period === 'PM') h24 += 12;
  const clampedMin = Math.max(0, Math.min(59, Math.round(Number(minute) || 0)));
  return `${String(h24).padStart(2, '0')}:${String(clampedMin).padStart(2, '0')}`;
}

export function useNewEventFormState({
  activeTimeZone,
  todayCairoIso,
  prayers,
  dailyRhythmPlan,
  lifeProfile,
  activeBlocks,
  todayPlaced,
  todayLocked,
  futureScheduleInput,
}: {
  activeTimeZone: string;
  todayCairoIso: string;
  prayers: PrayerTimeItem[];
  dailyRhythmPlan: DailyRhythmPlan;
  lifeProfile: LifeProfile;
  activeBlocks: ScheduleBlock[];
  todayPlaced?: DayTimelinePlacedItem[];
  todayLocked?: DayTimelineLockedBlock[];
  futureScheduleInput?: Omit<BuildTomorrowTimelineInput, 'tomorrowIso' | 'location' | 'specialFastDecisions'>;
}) {
  const [newEventModalOpen, setNewEventModalOpen] = useState(false);
  const [newEvTitle, setNewEvTitle] = useState('');
  const [newEvDescription, setNewEvDescription] = useState('');
  const [newEvDate, setNewEvDate] = useState(() => getDateIsoInTimeZone(activeTimeZone));
  const [newEvHour12, setNewEvHour12] = useState<number>(4);
  const [newEvMinute, setNewEvMinute] = useState<string>('');
  const [newEvPeriod, setNewEvPeriod] = useState<'AM' | 'PM'>('PM');
  const [newEvDuration, setNewEvDuration] = useState<number>(5);
  const [newEvAllowOverlap, setNewEvAllowOverlap] = useState(false);
  const [newEvConfirmStep, setNewEvConfirmStep] = useState(false);

  const newEventTime24 = useMemo(
    () => to24hFrom12h(newEvHour12, newEvMinute, newEvPeriod),
    [newEvHour12, newEvMinute, newEvPeriod]
  );

  const slotCheck = useMemo(() => {
    if (!newEventModalOpen) {
      return {
        conflict: { hasConflict: false, warnings: [] as string[], suggestedTime24: null, suggestedTime12Ar: null },
        busySpans: [] as ReturnType<typeof toSpans>,
        lockedSpans: [] as ReturnType<typeof toSpans>,
      };
    }
    const todayPlacedList: DayTimelinePlacedItem[] = todayPlaced ?? activeBlocks.map((b) => ({
      id: b.id, sourceId: b.id, kind: 'event', title: b.categoryAr, emoji: b.emojiPair,
      startMin: b.startMin, endMin: b.startMin + b.durationMin, durationMin: b.durationMin,
      completed: b.completed, energyCategory: 'light', scheduleBlock: b, scheduleBlockId: b.id,
    }));
    const evaluated = evaluateEventSlotConflict({
      targetDateIso: newEvDate,
      todayIso: todayCairoIso,
      today: { prayers, plan: dailyRhythmPlan, placedBlocks: todayPlacedList, lockedBlocks: todayLocked ?? [] },
      future: futureScheduleInput ? { ...futureScheduleInput, specialFastDecisions: loadSpecialFastDecisions() } : undefined,
      time24: newEventTime24,
      durationMinutes: newEvDuration ?? 0,
      allowOverlap: newEvAllowOverlap,
      profile: lifeProfile,
    });
    return {
      conflict: evaluated.conflict,
      busySpans: evaluated.occupiedBlocks.flatMap((b) => toSpans(b.startMin, b.durationMin)),
      lockedSpans: evaluated.lockedBlocks.filter(isBlockingAnchor).flatMap((b) => toSpans(b.startMin, b.endMin - b.startMin)),
    };
  }, [
    newEventModalOpen, newEventTime24, newEvDuration, newEvAllowOverlap, newEvDate,
    prayers, dailyRhythmPlan, lifeProfile, todayCairoIso, activeBlocks, todayPlaced, todayLocked, futureScheduleInput,
  ]);
  const newEventConflict = slotCheck.conflict;

  return {
    newEventModalOpen, setNewEventModalOpen,
    newEvTitle, setNewEvTitle,
    newEvDescription, setNewEvDescription,
    newEvDate, setNewEvDate,
    newEvHour12, setNewEvHour12,
    newEvMinute, setNewEvMinute,
    newEvPeriod, setNewEvPeriod,
    newEvDuration, setNewEvDuration,
    newEvAllowOverlap, setNewEvAllowOverlap,
    newEvConfirmStep, setNewEvConfirmStep,
    newEventTime24, newEventConflict,
    newEventBusySpans: slotCheck.busySpans,
    newEventLockedSpans: slotCheck.lockedSpans,
  };
}
