import { useCallback, useMemo, useState } from 'react';
import type {
  DailyRhythmPlan,
  DynamicHabit,
  DynamicHabitAnchor,
  DynamicHabitStatus,
  HabitCadence,
  HabitMagnet,
  HabitSunSessions,
  LifeProfile,
  PrayerTimeItem,
  ScheduleBlock,
} from '../../types/dayrhythm';
import type { SuhoorPolicy } from '../../types/rhythm/habits';
import type { ComputedSunlightSession } from '../../engines/sunlightEngine';
import { previewMagnetSlot } from '../../engines/rhythm/habitMagnet';
import { weekdayOfIso } from '../../engines/prayer/prayerWindows';
import { formatMinutes24h } from '../../engines/prayerEngine';
import { clampHabitDuration } from '../../engines/rhythm/habitLimits';
import { daysForCadence } from '../../engines/rhythm/dayToggle';
import { DEFAULT_LEAD_DAYS, habitLeadDays } from '../../engines/rhythm/habitLeadDays';
import { formFieldsFromHabit } from './habitForm/habitPayload';
import { dialAnchorAt } from './habitForm/radialDialMath';
import { checkHabitChoiceConflict } from './habitForm/habitChoiceConflict';

/**
 * Order matters: opening the new-habit form resets time, anchor and duration, so they are set after it.
 * The anchor must follow the time: the form reads `any-free-slot` as "no time".
 */
export function applyHabitAt(
  form: { open: () => void; setTime: (time24: string) => void; setAnchor: (anchor: DynamicHabitAnchor) => void; setDuration: (min: number) => void },
  slot: { startMin: number; durationMin: number; anchor: DynamicHabitAnchor }
): void {
  form.open();
  form.setTime(formatMinutes24h(slot.startMin));
  form.setAnchor(slot.anchor);
  form.setDuration(clampHabitDuration(slot.durationMin));
}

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
  const [habitAnchor, setHabitAnchor] = useState<DynamicHabitAnchor>('any-free-slot');
  const [habitDurationMin, setHabitDurationMin] = useState<number>(10);
  const [habitDaysOfWeek, setHabitDaysOfWeek] = useState<number[]>([]);
  const [habitSkipOnFasting, setHabitSkipOnFasting] = useState<boolean>(false);
  const [habitCadence, setHabitCadence] = useState<HabitCadence>('daily');
  const chooseHabitCadence = useCallback((next: HabitCadence) => {
    setHabitCadence(next);
    setHabitDaysOfWeek((days) => daysForCadence(next, days, todayCairoIso));
  }, [todayCairoIso]);
  const [upcomingLeadDays, setUpcomingLeadDays] = useState(DEFAULT_LEAD_DAYS);
  const [habitDayOfMonth, setHabitDayOfMonth] = useState<number>(1);
  const [habitBiweeklyStartIso, setHabitBiweeklyStartIso] = useState<string>('');
  const [habitIntervalDays, setHabitIntervalDays] = useState<number>(30);
  const [habitIntervalStartIso, setHabitIntervalStartIso] = useState<string>('');
  /** '' = anchor mode; HH:MM = fixed-time mode. */
  const [habitFixedTime24, setHabitFixedTime24] = useState<string>('');
  /** Set only when the user picks a prayer / sun link (or the habit already has one). */
  const [habitMagnet, setHabitMagnet] = useState<HabitMagnet | null>(null);
  const [habitSuhoorPolicy, setHabitSuhoorPolicy] = useState<SuhoorPolicy | undefined>(undefined);

  /** "تذكير فقط": the stored duration stays as it was. */
  const [habitReminderOnly, setHabitReminderOnly] = useState(false);

  /** "قفل الدمج": an exclusive habit. */
  const [habitLockMerge, setHabitLockMerge] = useState(false);

  const openNewHabitModal = useCallback(() => {
    setUpcomingLeadDays(DEFAULT_LEAD_DAYS);
    setEditingHabitId(null); setHabitTitle(''); setHabitStatus('active'); setHabitAnchor('any-free-slot');
    setHabitDurationMin(10); setHabitDaysOfWeek([]); setHabitSkipOnFasting(false); setHabitCadence('daily');
    setHabitDayOfMonth(Number(todayCairoIso.slice(8, 10)) || 1); setHabitBiweeklyStartIso(todayCairoIso); setHabitIntervalDays(30); setHabitIntervalStartIso(todayCairoIso);
    setHabitFixedTime24(''); setHabitMagnet(null); setHabitSuhoorPolicy(undefined); setHabitReminderOnly(false); setHabitLockMerge(false); setHabitModalOpen(true);
  }, [todayCairoIso]);

  /** New fixed-time habit starting in a free gap. */
  const openHabitAt = useCallback((startMin: number, durationMin: number) => {
    applyHabitAt(
      { open: openNewHabitModal, setTime: setHabitFixedTime24, setAnchor: setHabitAnchor, setDuration: setHabitDurationMin },
      { startMin, durationMin, anchor: dialAnchorAt(startMin, prayers, dailyRhythmPlan) }
    );
  }, [openNewHabitModal, prayers, dailyRhythmPlan]);

  const openEditHabitModal = useCallback((h: DynamicHabit) => {
    const f = formFieldsFromHabit(h, todayCairoIso);
    setUpcomingLeadDays(habitLeadDays(f.upcomingLeadDays));
    setEditingHabitId(h.id); setHabitTitle(h.title); setHabitStatus(h.status); setHabitAnchor(f.anchor);
    setHabitDurationMin(f.durationMin); setHabitDaysOfWeek(f.daysOfWeek); setHabitSkipOnFasting(f.skipOnFasting);
    setHabitCadence(f.cadence); setHabitDayOfMonth(f.dayOfMonth); setHabitBiweeklyStartIso(f.biweeklyStartIso); setHabitIntervalDays(f.intervalDays); setHabitIntervalStartIso(f.intervalStartIso);
    setHabitFixedTime24(f.fixedTime24); setHabitMagnet(f.magnet); setHabitSuhoorPolicy(f.suhoorPolicy); setHabitReminderOnly(Boolean(f.reminderOnly)); setHabitLockMerge(Boolean(f.lockMerge)); setHabitModalOpen(true);
  }, [todayCairoIso]);

  const previewHabitMagnet = useCallback(
    (magnet: HabitMagnet, sunSessionsOverride?: HabitSunSessions) =>
      previewMagnetSlot(editingHabitId, magnet, habitDurationMin, habits, {
        todayIso: todayCairoIso, weekday: weekdayOfIso(todayCairoIso), prayers, plan: dailyRhythmPlan,
        profile: lifeProfile, sunSessions: sunSessionsOverride ?? sunlightSessions,
      }, habitSuhoorPolicy, habitReminderOnly, habitLockMerge),
    [editingHabitId, habitDurationMin, habits, todayCairoIso, prayers, dailyRhythmPlan, lifeProfile, sunlightSessions, habitSuhoorPolicy, habitReminderOnly, habitLockMerge]
  );

  // Unified verdict shared with the timeline placer while the habit modal is open.
  const habitConflict = useMemo(
    () =>
      checkHabitChoiceConflict({
        magnet: habitModalOpen ? habitMagnet : null,
        magnetSlot: habitModalOpen && habitMagnet ? previewHabitMagnet(habitMagnet) : undefined,
        anchor: habitModalOpen ? habitAnchor : 'any-free-slot',
        fixedTime24: habitModalOpen ? habitFixedTime24 : '',
        durationMin: habitDurationMin, reminderOnly: habitReminderOnly, todayIso: todayCairoIso, prayers, plan: dailyRhythmPlan,
        profile: lifeProfile, sunSessions: sunlightSessions, occupiedBlocks: activeBlocks,
        habits, editingHabitId, suhoorPolicy: habitSuhoorPolicy, lockMerge: habitLockMerge,
      }),
    [habitModalOpen, habitMagnet, previewHabitMagnet, habitAnchor, habitFixedTime24, habitDurationMin, habitReminderOnly, todayCairoIso, prayers, dailyRhythmPlan, lifeProfile, sunlightSessions, activeBlocks, habits, editingHabitId, habitSuhoorPolicy, habitLockMerge]
  );

  return {
    habitModalOpen, setHabitModalOpen,
    editingHabitId, setEditingHabitId,
    habitTitle, setHabitTitle,
    habitStatus, setHabitStatus,
    habitAnchor, setHabitAnchor,
    habitDurationMin, setHabitDurationMin,
    habitDaysOfWeek, setHabitDaysOfWeek,
    habitSkipOnFasting, setHabitSkipOnFasting,
    habitCadence, setHabitCadence: chooseHabitCadence,
    upcomingLeadDays, setUpcomingLeadDays,
    habitDayOfMonth, setHabitDayOfMonth,
    habitBiweeklyStartIso, setHabitBiweeklyStartIso,
    habitIntervalDays, setHabitIntervalDays, habitIntervalStartIso,
    habitFixedTime24, setHabitFixedTime24,
    habitMagnet, setHabitMagnet, previewHabitMagnet,
    habitSuhoorPolicy, setHabitSuhoorPolicy, habitList: habits,
    habitReminderOnly, setHabitReminderOnly,
    habitLockMerge, setHabitLockMerge,
    openNewHabitModal, openHabitAt, openEditHabitModal, habitConflict,
  };
}
