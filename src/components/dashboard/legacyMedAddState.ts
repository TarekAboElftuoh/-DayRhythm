import type { Dispatch, SetStateAction } from 'react';
import type { AppLanguage, MedicationFastingPolicy } from '../../types/dayrhythm';
import type { DashboardViewProps } from './types';
import type { DashboardController } from './useDashboardController';

type Setter<T> = Dispatch<SetStateAction<T>>;

/**
 * Local shape of the retired ~30-field add-form state, so the legacy MedicationAddForm /
 * MedicationAdvancedFields keep type-checking without the controller exposing it.
 */
// shortcut: Wave 4 deletes this file together with the legacy add form.
export interface LegacyMedAddState {
  language: AppLanguage;
  todayCairoIso: string;
  onAddMedication: DashboardViewProps['onAddMedication'];
  onOpenAssistantWithPrompt: (prompt: string) => void;
  applyTime24To12hPicker: DashboardController['applyTime24To12hPicker'];
  medLockedIntervals: DashboardController['medLockedIntervals'];
  setShowAddMedForm: Setter<boolean>;
  showMedAdvanced: boolean;
  setShowMedAdvanced: Setter<boolean>;
  newMedName: string;
  setNewMedName: Setter<string>;
  newMedHour12: number;
  setNewMedHour12: Setter<number>;
  newMedMinute: string;
  setNewMedMinute: Setter<string>;
  newMedPeriod: 'AM' | 'PM';
  setNewMedPeriod: Setter<'AM' | 'PM'>;
  newMedTimes24: string[];
  setNewMedTimes24: Setter<string[]>;
  newMedDaysOfWeek: number[];
  setNewMedDaysOfWeek: Setter<number[]>;
  newMedFastingPolicy: MedicationFastingPolicy;
  setNewMedFastingPolicy: Setter<MedicationFastingPolicy>;
  newMedNote: string;
  setNewMedNote: Setter<string>;
  newMedRemainingDoses: string;
  setNewMedRemainingDoses: Setter<string>;
  setNewMedCourseEnd: Setter<string>;
  newMedRefillAlertDays: number;
  setNewMedRefillAlertDays: Setter<number>;
  newMedCurrentTime24: string;
  newMedConflict: {
    hasConflict: boolean;
    warnings: string[];
    suggestedTime24: string | null;
    suggestedTime12Ar: string | null;
  };
  newMedLockedConflict: { time24: string; anchorLabel: string } | null;
}
