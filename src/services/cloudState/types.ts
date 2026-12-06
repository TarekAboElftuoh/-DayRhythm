import { db } from '../../firebase/core';
import type { AppSyncSettings, OnePlusDeviceSettings } from '../../firebase/typesAndDefaults';
import {
  CreativeActivityItem,
  DualStreaks,
  DynamicHabit,
  HydrationDayLog,
  MedicationItem,
  MemoryItem,
  PeriodicRitualStatus,
  PomodoroState,
  QuietModeType,
  SunlightSettings,
  SurfaceTheme,
  TaskSoundCategory,
  TravelState,
  UiPrefs,
  WorkspaceSyncSignal,
} from '../../types/dayrhythm';
import type { LifeProfile } from '../../types/rhythm/profile';

export type { LifeProfile, SanctuarySilenceMode } from '../../types/rhythm/profile';

declare module '../../types/dayrhythm' {
  interface SilentNotificationItem {
    description?: string;
  }
}

export interface ActiveAlarmItem {
  id: string;
  uid: string;
  title: string;
  body?: string;
  category: TaskSoundCategory;
  status: 'ringing' | 'dismissed' | 'snoozed';
  originClientId: string;
  dismissedByClientId?: string;
  firedAtMs: number;
  dismissedAtMs?: number;
  medicationId?: string;
  doseTime24?: string;
  taskId?: string;
  taskListId?: string;
}

export interface UserSettingsPayload {
  lifeProfile?: LifeProfile;
  deviceSettings?: OnePlusDeviceSettings;
  appSettings?: AppSyncSettings;
  quietMode?: QuietModeType;
  adhanOverrideSilent?: boolean;
  sanctuaryOverrideUntilMs?: number;
  surfaceTheme?: SurfaceTheme;
  hydrationHistory?: HydrationDayLog[];
  streaks?: DualStreaks;
  uiPrefs?: UiPrefs;
  medications?: MedicationItem[];
  medicationsUpdatedAt?: number;
  deletedMedicationIds?: string[];
  creativeActivities?: CreativeActivityItem[];
  habits?: DynamicHabit[];
  memories?: MemoryItem[];
  hydrationDateKey?: string;
  cupsLogged?: number;
  targetCups?: number;
  hydrationWeeklyCounts?: number[];
  hydrationSlotOpIds?: string[];
  hydrationRemovedOpIds?: string[];
  hydrationUpdatedAtMs?: number;
  dailyCommitmentDays?: number;
  dailyCommitmentDoneToday?: boolean;
  waterTargetDays?: number;
  waterTargetDoneToday?: boolean;
  completedOverrides?: Record<string, boolean>;
  completedOverrideDates?: Record<string, string>;
  specialFastDecisions?: Record<string, 'fasting' | 'normal'>;
  sunlightSettings?: SunlightSettings;
  sunlightSettingsUpdatedAt?: number;
  fastingOverride?: 'auto' | 'fasting' | 'normal';
  fastingOverrideDateKey?: string;
  isFridayMode?: boolean;
  includeBiweeklyPcCleanup?: boolean;
  periodicRituals?: PeriodicRitualStatus[];
  travelState?: TravelState;
  pomodoro?: PomodoroState;
  dismissedKeys?: string[];
  syncSignal?: WorkspaceSyncSignal;
  originClientId?: string;
  fieldUpdatedAtMs?: Record<string, number>;
  lastDismissSignal?: {
    timestampMs: number;
    scope: string;
    action: string;
    clientId: string;
  };
  updatedAtMs?: number;
}

export interface HydrationMergeInput {
  dateKey: string;
  targetCups: number;
  cupsLogged: number;
  slotOpIds?: string[];
  removedOpIds?: string[];
  updatedAtMs?: number;
}

export interface HydrationMergeResult {
  dateKey: string;
  targetCups: number;
  cupsLogged: number;
  slots: boolean[];
  slotOpIds: string[];
  removedOpIds: string[];
  updatedAtMs: number;
}

