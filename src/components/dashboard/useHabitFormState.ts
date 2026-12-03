import { useCallback, useMemo, useState } from 'react';
import type {
  DailyRhythmPlan,
  DynamicHabit,
  DynamicHabitAnchor,
  DynamicHabitStatus,
  HabitCadence,
  LifeProfile,
  PrayerTimeItem,
  ScheduleBlock,
} from '../../types/dayrhythm';
import type { ComputedSunlightSession } from '../../engines/sunlightEngine';
import { anchorWindowStart } from '../../engines/rhythm/habitAnchors';
import {
  checkSmartScheduleConflict,
  getHabitAnchorWindow,
} from '../../engines/lifeRhythmEngine';

export function useHabitFormState({
  todayCairoIso,
  prayers,
  dailyRhythmPlan,
  lifeProfile,
  sunlightSessions,
  activeBlocks,
}: {
  todayCairoIso: string;
  prayers: PrayerTimeItem[];
  dailyRhythmPlan: DailyRhythmPlan;
  lifeProfile: LifeProfile;
  sunlightSessions?: ComputedSunlightSession[];
  activeBlocks: ScheduleBlock[];
}) {
  const [habitModalOpen, setHabitModalOpen] = useState(false);
  const [editingHabitId, setEditingHabitId] = useState<string | null>(null);
  const [habitTitle, setHabitTitle] = useState('');
  const [habitStatus, setHabitStatus] = useState<DynamicHabitStatus>('active');
  const [habitAnchor, setHabitAnchor] = useState<DynamicHabitAnchor>('sunrise-light');
  const [habitDurationMin, setHabitDurationMin] = useState<number>(30);
  const [habitDaysOfWeek, setHabitDaysOfWeek] = useState<number[]>([]);
  const [habitSkipOnFasting, setHabitSkipOnFasting] = useState<boolean>(false);
  const [habitCadence, setHabitCadence] = useState<HabitCadence>('daily');
  const [habitDayOfMonth, setHabitDayOfMonth] = useState<number>(1);
  const [habitBiweeklyStartIso, setHabitBiweeklyStartIso] = useState<string>('');
  /** '' = anchor mode; HH:MM = fixed-time mode. */
  const [habitFixedTime24, setHabitFixedTime24] = useState<string>('');

  const openNewHabitModal = useCallback(() => {
    setEditingHabitId(null); setHabitTitle(''); setHabitStatus('active'); setHabitAnchor('sunrise-light');
    setHabitDurationMin(30); setHabitDaysOfWeek([]); setHabitSkipOnFasting(false); setHabitCadence('daily');
    setHabitDayOfMonth(Number(todayCairoIso.slice(8, 10)) || 1); setHabitBiweeklyStartIso(todayCairoIso);
    setHabitFixedTime24(''); setHabitModalOpen(true);
  }, [todayCairoIso]);

  const openEditHabitModal = useCallback((h: DynamicHabit) => {
    setEditingHabitId(h.id); setHabitTitle(h.title); setHabitStatus(h.status); setHabitAnchor(h.anchor);
    setHabitDurationMin(h.durationMin || 30); setHabitDaysOfWeek(Array.isArray(h.daysOfWeek) ? h.daysOfWeek : []);
    setHabitSkipOnFasting(Boolean(h.skipOnFasting));
    setHabitCadence(h.cadence ?? (h.daysOfWeek && h.daysOfWeek.length > 0 ? 'weekly' : 'daily'));
    setHabitDayOfMonth(h.dayOfMonth ?? (Number(todayCairoIso.slice(8, 10)) || 1));
    setHabitBiweeklyStartIso(h.biweeklyStartIso ?? todayCairoIso);
    setHabitFixedTime24(h.fixedTime24 ?? ''); setHabitModalOpen(true);
  }, [todayCairoIso]);

  // Same formula as Add Event; only evaluated in Fixed Time mode while the habit modal is open.
  const habitConflict = useMemo(() => {
    const win = habitFixedTime24 || habitAnchor === 'any-free-slot' ? null : getHabitAnchorWindow(habitAnchor, prayers, dailyRhythmPlan, lifeProfile, sunlightSessions, habitDurationMin);
    const boundMin = win ? anchorWindowStart(win, habitDurationMin) : null;
    const time24 = habitFixedTime24 || (boundMin == null ? '' : `${String(Math.floor((boundMin % 1440) / 60)).padStart(2, '0')}:${String(Math.round(boundMin) % 60).padStart(2, '0')}`);
    if (!habitModalOpen || !time24) return { hasConflict: false, warnings: [] as string[], suggestedTime24: null, suggestedTime12Ar: null };
    return checkSmartScheduleConflict({
      time24, durationMinutes: Math.max(0, Math.min(480, Math.round(habitDurationMin ?? 0))),
      dateIso: todayCairoIso, prayers, plan: dailyRhythmPlan, profile: lifeProfile,
      occupiedBlocks: activeBlocks,
    });
  }, [habitModalOpen, habitFixedTime24, habitAnchor, habitDurationMin, todayCairoIso, prayers, dailyRhythmPlan, lifeProfile, sunlightSessions, activeBlocks]);

  return {
    habitModalOpen, setHabitModalOpen,
    editingHabitId, setEditingHabitId,
    habitTitle, setHabitTitle,
    habitStatus, setHabitStatus,
    habitAnchor, setHabitAnchor,
    habitDurationMin, setHabitDurationMin,
    habitDaysOfWeek, setHabitDaysOfWeek,
    habitSkipOnFasting, setHabitSkipOnFasting,
    habitCadence, setHabitCadence,
    habitDayOfMonth, setHabitDayOfMonth,
    habitBiweeklyStartIso, setHabitBiweeklyStartIso,
    habitFixedTime24, setHabitFixedTime24,
    openNewHabitModal, openEditHabitModal, habitConflict,
  };
}
