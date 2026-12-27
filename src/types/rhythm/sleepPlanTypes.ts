export type SeasonalSleepMode = 'long_night' | 'medium_night' | 'short_night';

export interface SeasonalSleepPlan {
  mode: SeasonalSleepMode;
  isFasting: boolean;
  isRamadan: boolean;
  targetSleepMin: number;
  wakeTimeMin: number;
  earliestBedtimeMin: number;
  bedtimeMin: number;
  availableNightMin: number;
  nightSleepMin: number;
  nightDurationMin?: number;
  deficitMin: number;
  postFajrStartMin: number | null;
  postFajrEndMin: number | null;
  postFajrDurationMin: number;
  postFajrSleepMin?: number;
  postFajrIsCore?: boolean;
  postDhuhrNapStartMin: number | null;
  postDhuhrNapDurationMin: number;
  postDhuhrNapSleepMin?: number;
  totalSleepMin: number;
  coreFeasible?: boolean;
  coreShortfallMin?: number;
  conflictWarningAr?: string;
}

export type SeasonalSleepPhase =
  | 'abundant_winter'
  | 'balanced_equinox'
  | 'transitional_tight'
  | 'short_summer_night';

export interface SeasonalSleepGuidance {
  phase: SeasonalSleepPhase;
  mode?: SeasonalSleepMode;
  phaseLabelAr: string;
  astronomicalNightMin: number;
  completedCycles: number;
  windDownStartMin: number;
  caffeineCutoffMin: number;
  nsdrWindowAr: string;
  protocolSummaryAr: string;
  postFajrStartMin?: number | null;
  postFajrEndMin?: number | null;
  postFajrDurationMin?: number;
  postFajrSleepMin?: number;
  postFajrIsCore?: boolean;
  coreFeasible?: boolean;
  coreShortfallMin?: number;
  conflictWarningAr?: string;
  summerMinNightMin?: number;
  winterMaxNightMin?: number;
}
