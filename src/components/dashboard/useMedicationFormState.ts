import { useMemo, useState } from 'react';
import type {
  AppLanguage,
  DailyRhythmPlan,
  LifeProfile,
  MedicationFastingPolicy,
  MedicationItem,
  PrayerTimeItem,
  ScheduleBlock,
} from '../../types/dayrhythm';
import { formatTime24To12h } from '../../engines/prayerEngine';
import { checkSmartScheduleConflict } from '../../engines/lifeRhythmEngine';
import { buildMedLockedIntervals, findLockedAt, t24ToMin } from './medLockedAnchors';
import { to24hFrom12h } from './useNewEventFormState';

export function useMedicationFormState({
  prayers,
  dailyRhythmPlan,
  lifeProfile,
  activeBlocks,
  language,
}: {
  prayers: PrayerTimeItem[];
  dailyRhythmPlan: DailyRhythmPlan;
  lifeProfile: LifeProfile;
  activeBlocks: ScheduleBlock[];
  language: AppLanguage;
}) {
  const [pendingDeleteMed, setPendingDeleteMed] = useState<MedicationItem | null>(null);
  const [deleteMedStep, setDeleteMedStep] = useState<1 | 2>(1);
  const [deleteMedConfirmed, setDeleteMedConfirmed] = useState(false);

  const [showAddMedForm, setShowAddMedForm] = useState(false);
  const [showMedAdvanced, setShowMedAdvanced] = useState(false);
  const [showEditMedAdvanced, setShowEditMedAdvanced] = useState(false);
  const [editingMedId, setEditingMedId] = useState<string | null>(null);

  const [editMedName, setEditMedName] = useState('');
  const [editMedHour12, setEditMedHour12] = useState<number>(8);
  const [editMedMinute, setEditMedMinute] = useState<string>('00');
  const [editMedPeriod, setEditMedPeriod] = useState<'AM' | 'PM'>('AM');
  const [editMedTimes24, setEditMedTimes24] = useState<string[]>([]);
  const [editMedDaysOfWeek, setEditMedDaysOfWeek] = useState<number[]>([]);
  const [editMedFastingPolicy, setEditMedFastingPolicy] = useState<MedicationFastingPolicy>('auto-nearest');
  const [editMedNote, setEditMedNote] = useState('');
  const [editMedCourseEnd, setEditMedCourseEnd] = useState('');
  const [editMedRemainingDoses, setEditMedRemainingDoses] = useState('');
  const [editMedRefillAlertDays, setEditMedRefillAlertDays] = useState<number>(3);

  const [newMedName, setNewMedName] = useState('');
  const [newMedHour12, setNewMedHour12] = useState<number>(8);
  const [newMedMinute, setNewMedMinute] = useState<string>('');
  const [newMedPeriod, setNewMedPeriod] = useState<'AM' | 'PM'>('AM');
  const [newMedTimes24, setNewMedTimes24] = useState<string[]>([]);
  const [newMedDaysOfWeek, setNewMedDaysOfWeek] = useState<number[]>([]);
  const [newMedFastingPolicy, setNewMedFastingPolicy] = useState<MedicationFastingPolicy>('auto-nearest');
  const [newMedNote, setNewMedNote] = useState('');
  const [newMedCourseEnd, setNewMedCourseEnd] = useState('');
  const [newMedRemainingDoses, setNewMedRemainingDoses] = useState('');
  const [newMedRefillAlertDays, setNewMedRefillAlertDays] = useState<number>(3);
  const [newMedSyncCalendar, setNewMedSyncCalendar] = useState(true);

  const [editingStockMedId, setEditingStockMedId] = useState<string | null>(null);
  const [editStockDosesInput, setEditStockDosesInput] = useState<string>('');
  const [editStockAlertDays, setEditStockAlertDays] = useState<number>(3);
  const [purchaseMedId, setPurchaseMedId] = useState<string | null>(null);
  const [purchaseAddDoses, setPurchaseAddDoses] = useState<string>('30');
  const [purchaseMode, setPurchaseMode] = useState<'add' | 'set'>('add');
  const [purchaseAlertDays, setPurchaseAlertDays] = useState<number>(3);

  const openPurchaseRestockForm = (med: MedicationItem) => {
    if (purchaseMedId === med.id) { setPurchaseMedId(null); return; }
    setPurchaseMedId(med.id);
    setPurchaseAddDoses(String(med.packSize ?? (med.totalDoses && med.totalDoses > 0 ? med.totalDoses : 30)));
    setPurchaseMode('add');
    setPurchaseAlertDays(med.refillAlertDays ?? 3);
  };

  const newMedCurrentTime24 = useMemo(
    () => to24hFrom12h(newMedHour12, newMedMinute, newMedPeriod),
    [newMedHour12, newMedMinute, newMedPeriod]
  );

  const newMedConflict = useMemo(() => {
    if (!showAddMedForm) return { hasConflict: false, warnings: [] as string[], suggestedTime24: null, suggestedTime12Ar: null };
    const timesToCheck = newMedTimes24.length > 0 ? newMedTimes24 : [newMedCurrentTime24];
    const allWarnings: string[] = []; let firstSuggested24: string | null = null; let firstSuggested12: string | null = null;
    for (const t24 of timesToCheck) {
      const res = checkSmartScheduleConflict({
        time24: t24, durationMinutes: 15, daysOfWeek: newMedDaysOfWeek, isOralMedication: true,
        prayers, plan: dailyRhythmPlan, profile: lifeProfile, occupiedBlocks: activeBlocks,
      });
      if (res.hasConflict) {
        for (const w of res.warnings) {
          const prefixed = timesToCheck.length > 1 ? `(${formatTime24To12h(t24, language)}) ${w}` : w;
          if (!allWarnings.includes(prefixed)) allWarnings.push(prefixed);
        }
        if (!firstSuggested24 && res.suggestedTime24) { firstSuggested24 = res.suggestedTime24; firstSuggested12 = res.suggestedTime12Ar; }
      }
    }
    return { hasConflict: allWarnings.length > 0, warnings: allWarnings, suggestedTime24: firstSuggested24, suggestedTime12Ar: firstSuggested12 };
  }, [showAddMedForm, newMedTimes24, newMedCurrentTime24, newMedDaysOfWeek, prayers, dailyRhythmPlan, lifeProfile, activeBlocks, language]);

  const editMedCurrentTime24 = useMemo(
    () => to24hFrom12h(editMedHour12, editMedMinute, editMedPeriod),
    [editMedHour12, editMedMinute, editMedPeriod]
  );

  // Locked anchors (obligatory prayers + sleep + isHardBlock events) that medication doses must not land in.
  const medLockedIntervals = useMemo(
    () => buildMedLockedIntervals(prayers, dailyRhythmPlan, lifeProfile, activeBlocks),
    [prayers, dailyRhythmPlan, lifeProfile, activeBlocks]
  );

  const findMedLockedConflict = (times: string[]): { time24: string; anchorLabel: string } | null => {
    for (const t24 of times) {
      const min = t24ToMin(t24);
      const hit = min === null ? null : findLockedAt(min, medLockedIntervals);
      if (hit) return { time24: t24, anchorLabel: hit.labelAr };
    }
    return null;
  };

  const newMedLockedConflict = showAddMedForm
    ? findMedLockedConflict(newMedTimes24.length > 0 ? newMedTimes24 : [newMedCurrentTime24])
    : null;
  const editMedLockedConflict = findMedLockedConflict(
    editMedTimes24.length > 0 ? editMedTimes24 : [editMedCurrentTime24]
  );

  return {
    pendingDeleteMed, setPendingDeleteMed, deleteMedStep, setDeleteMedStep, deleteMedConfirmed, setDeleteMedConfirmed,
    showAddMedForm, setShowAddMedForm, showMedAdvanced, setShowMedAdvanced, showEditMedAdvanced, setShowEditMedAdvanced,
    editingMedId, setEditingMedId,
    editMedName, setEditMedName, editMedHour12, setEditMedHour12, editMedMinute, setEditMedMinute,
    editMedPeriod, setEditMedPeriod, editMedTimes24, setEditMedTimes24, editMedDaysOfWeek, setEditMedDaysOfWeek,
    editMedFastingPolicy, setEditMedFastingPolicy, editMedNote, setEditMedNote, editMedCourseEnd, setEditMedCourseEnd,
    editMedRemainingDoses, setEditMedRemainingDoses, editMedRefillAlertDays, setEditMedRefillAlertDays,
    newMedName, setNewMedName, newMedHour12, setNewMedHour12, newMedMinute, setNewMedMinute,
    newMedPeriod, setNewMedPeriod, newMedTimes24, setNewMedTimes24, newMedDaysOfWeek, setNewMedDaysOfWeek,
    newMedFastingPolicy, setNewMedFastingPolicy, newMedNote, setNewMedNote, newMedCourseEnd, setNewMedCourseEnd,
    newMedRemainingDoses, setNewMedRemainingDoses, newMedRefillAlertDays, setNewMedRefillAlertDays,
    newMedSyncCalendar, setNewMedSyncCalendar,
    editingStockMedId, setEditingStockMedId, editStockDosesInput, setEditStockDosesInput, editStockAlertDays, setEditStockAlertDays,
    purchaseMedId, setPurchaseMedId, purchaseAddDoses, setPurchaseAddDoses, purchaseMode, setPurchaseMode, purchaseAlertDays, setPurchaseAlertDays,
    openPurchaseRestockForm, newMedCurrentTime24, newMedConflict, medLockedIntervals, newMedLockedConflict, editMedLockedConflict,
  };
}
