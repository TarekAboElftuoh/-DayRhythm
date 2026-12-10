import { useMemo, useState } from 'react';
import type { DailyRhythmPlan, LifeProfile, PrayerTimeItem, ScheduleBlock } from '../../types/dayrhythm';
import { getDateIsoInTimeZone } from '../../engines/prayerEngine';
import { checkSmartScheduleConflict } from '../../engines/lifeRhythmEngine';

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
}: {
  activeTimeZone: string;
  todayCairoIso: string;
  prayers: PrayerTimeItem[];
  dailyRhythmPlan: DailyRhythmPlan;
  lifeProfile: LifeProfile;
  activeBlocks: ScheduleBlock[];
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

  const newEventConflict = useMemo(() => {
    if (!newEventModalOpen) return { hasConflict: false, warnings: [] as string[], suggestedTime24: null, suggestedTime12Ar: null };
    return checkSmartScheduleConflict({
      time24: newEventTime24, durationMinutes: Math.max(0, Math.min(480, Math.round(newEvDuration ?? 0))),
      dateIso: newEvDate, prayers, plan: dailyRhythmPlan, profile: lifeProfile,
      occupiedBlocks: !newEvAllowOverlap && newEvDate === todayCairoIso ? activeBlocks : [],
    });
  }, [newEventModalOpen, newEventTime24, newEvDuration, newEvAllowOverlap, newEvDate, prayers, dailyRhythmPlan, lifeProfile, todayCairoIso, activeBlocks]);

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
  };
}
