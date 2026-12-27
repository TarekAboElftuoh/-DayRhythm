import { useMemo, useState } from 'react';
import type {
  DailyRhythmPlan,
  LifeProfile,
  MedicationItem,
  PrayerTimeItem,
  ScheduleBlock,
} from '../../types/dayrhythm';
import { buildMedLockedIntervals } from './medLockedAnchors';

/** Single add/edit sheet state: `null` = closed. */
export type MedEditorState = { mode: 'add'; medId?: undefined } | { mode: 'edit'; medId: string; section?: 'stock' };

export function useMedicationFormState({
  prayers,
  dailyRhythmPlan,
  lifeProfile,
  activeBlocks,
}: {
  prayers: PrayerTimeItem[];
  dailyRhythmPlan: DailyRhythmPlan;
  lifeProfile: LifeProfile;
  activeBlocks: ScheduleBlock[];
}) {
  const [medEditor, setMedEditor] = useState<MedEditorState | null>(null);
  const openAddMed = () => setMedEditor({ mode: 'add' });
  const openEditMed = (medId: string, section?: 'stock') => setMedEditor({ mode: 'edit', medId, section });
  const closeMedEditor = () => setMedEditor(null);

  const [pendingDeleteMed, setPendingDeleteMed] = useState<MedicationItem | null>(null);
  const [deleteMedStep, setDeleteMedStep] = useState<1 | 2>(1);
  const [deleteMedConfirmed, setDeleteMedConfirmed] = useState(false);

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

  // Locked anchors (obligatory prayers + sleep + isHardBlock events) that medication doses must not land in.
  const medLockedIntervals = useMemo(
    () => buildMedLockedIntervals(prayers, dailyRhythmPlan, lifeProfile, activeBlocks),
    [prayers, dailyRhythmPlan, lifeProfile, activeBlocks]
  );

  return {
    medEditor, openAddMed, openEditMed, closeMedEditor,
    pendingDeleteMed, setPendingDeleteMed, deleteMedStep, setDeleteMedStep, deleteMedConfirmed, setDeleteMedConfirmed,
    purchaseMedId, setPurchaseMedId, purchaseAddDoses, setPurchaseAddDoses, purchaseMode, setPurchaseMode,
    purchaseAlertDays, setPurchaseAlertDays, openPurchaseRestockForm, medLockedIntervals,
  };
}
