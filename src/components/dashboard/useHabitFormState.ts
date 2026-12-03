import { useCallback, useMemo, useState } from 'react';
import type {
  DailyRhythmPlan,
  DynamicHabit,
  DynamicHabitAnchor,
  DynamicHabitStatus,
  HabitCadence,
  HabitMagnet,
  LifeProfile,
  PrayerTimeItem,
  ScheduleBlock,
} from '../../types/dayrhythm';
import type { ComputedSunlightSession } from '../../engines/sunlightEngine';
import { anchorWindowStart } from '../../engines/rhythm/habitAnchors';
import { previewMagnetSlot } from '../../engines/rhythm/habitMagnet';
import { weekdayOfIso } from '../../engines/prayer/prayerWindows';
import { formFieldsFromHabit } from './habitForm/habitPayload';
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
  habits,
}: {
  habits: DynamicHabit[];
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
  /** Set only when the user picks a prayer / sun link (or the habit already has one). */
  const [habitMagnet, setHabitMagnet] = useState<HabitMagnet | null>(null);

  const openNewHabitModal = useCallback(() => {
    setEditingHabitId(null); setHabitTitle(''); setHabitStatus('active'); setHabitAnchor('sunrise-light');
    setHabitDurationMin(30); setHabitDaysOfWeek([]); setHabitSkipOnFasting(false); setHabitCadence('daily');
    setHabitDayOfMonth(Number(todayCairoIso.slice(8, 10)) || 1); setHabitBiweeklyStartIso(todayCairoIso);
    setHabitFixedTime24(''); setHabitMagnet(null); setHabitModalOpen(true);
  }, [todayCairoIso]);

  const openEditHabitModal = useCallback((h: DynamicHabit) => {
    const f = formFieldsFromHabit(h, todayCairoIso);
    setEditingHabitId(h.id); setHabitTitle(h.title); setHabitStatus(h.status); setHabitAnchor(f.anchor);
    setHabitDurationMin(f.durationMin); setHabitDaysOfWeek(f.daysOfWeek); setHabitSkipOnFasting(f.skipOnFasting);
    setHabitCadence(f.cadence); setHabitDayOfMonth(f.dayOfMonth); setHabitBiweeklyStartIso(f.biweeklyStartIso);
    setHabitFixedTime24(f.fixedTime24); setHabitMagnet(f.magnet); setHabitModalOpen(true);
  }, [todayCairoIso]);

  const previewHabitMagnet = useCallback(
    (magnet: HabitMagnet) =>
      previewMagnetSlot(editingHabitId, magnet, habitDurationMin, habits, {
        todayIso: todayCairoIso, weekday: weekdayOfIso(todayCairoIso), prayers, plan: dailyRhythmPlan,
        profile: lifeProfile, sunSessions: sunlightSessions,
      }),
    [editingHabitId, habitDurationMin, habits, todayCairoIso, prayers, dailyRhythmPlan, lifeProfile, sunlightSessions]
  );

  // Same formula as Add Event; only evaluated in Fixed Time mode while the habit modal is open.
  const habitConflict = useMemo(() => {
    const none = { hasConflict: false, warnings: [] as string[], suggestedTime24: null, suggestedTime12Ar: null };
    const linked = habitMagnet ? previewHabitMagnet(habitMagnet) : undefined;
    // A blocked link means "not placed": no suggestion, since moving it would silently unlink it.
    if (habitModalOpen && linked?.blocked) return { ...none, hasConflict: true, warnings: [linked.blocked.reasonAr] };
    // The shared check pads short items to 10 min, which would flag a 5-min habit flush against a prayer.
    if (linked && habitDurationMin < 10) return none;
    const win = habitMagnet || habitFixedTime24 || habitAnchor === 'any-free-slot' ? null : getHabitAnchorWindow(habitAnchor, prayers, dailyRhythmPlan, lifeProfile, sunlightSessions, habitDurationMin);
    const boundMin = win ? anchorWindowStart(win, habitDurationMin) : null;
    const time24 = (linked ? `${String(Math.floor(linked.startMin / 60)).padStart(2, '0')}:${String(linked.startMin % 60).padStart(2, '0')}` : habitFixedTime24) || (boundMin == null ? '' : `${String(Math.floor((boundMin % 1440) / 60)).padStart(2, '0')}:${String(Math.round(boundMin) % 60).padStart(2, '0')}`);
    if (!habitModalOpen || !time24) return none;
    return checkSmartScheduleConflict({
      time24, durationMinutes: Math.max(0, Math.min(480, Math.round(habitDurationMin ?? 0))),
      dateIso: todayCairoIso, prayers, plan: dailyRhythmPlan, profile: lifeProfile,
      occupiedBlocks: activeBlocks,
    });
  }, [habitModalOpen, habitMagnet, previewHabitMagnet, habitFixedTime24, habitAnchor, habitDurationMin, todayCairoIso, prayers, dailyRhythmPlan, lifeProfile, sunlightSessions, activeBlocks]);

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
    habitMagnet, setHabitMagnet, previewHabitMagnet,
    openNewHabitModal, openEditHabitModal, habitConflict,
  };
}
