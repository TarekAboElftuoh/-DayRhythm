import type { SeasonalSleepGuidance, SeasonalSleepPhase } from '../../types/dayrhythm';
import { formatMinutes12h } from '../prayerEngine';
import { formatDurationAr, wrap1440 } from './constants';

export function buildSeasonalSleepGuidance(params: {
  coreNightSleepMin: number;
  bedtimeMin: number;
  wakeMin: number;
  maghrib: number;
  targetSleepMin: number;
  availableNightMin: number;
  solvedMode: SeasonalSleepGuidance['mode'];
  qailulahStartMin: number | null;
  qailulahDurationMin: number;
  postFajrStartMin: number | null;
  postFajrEndMin: number | null;
  postFajrDurationMin: number;
  postFajrSleepMin?: number;
  postFajrIsCore?: boolean;
  coreFeasible?: boolean;
  coreShortfallMin?: number;
  conflictWarningAr?: string;
}): SeasonalSleepGuidance {
  const {
    coreNightSleepMin,
    bedtimeMin,
    wakeMin,
    maghrib,
    targetSleepMin,
    availableNightMin,
    solvedMode,
    qailulahStartMin,
    qailulahDurationMin,
    postFajrStartMin,
    postFajrEndMin,
    postFajrDurationMin,
    postFajrSleepMin,
    postFajrIsCore,
    coreFeasible,
    coreShortfallMin,
    conflictWarningAr,
  } = params;

  const completedCycles = Math.floor(coreNightSleepMin / 90);
  const caffeineCutoffMin = wrap1440(bedtimeMin - 8 * 60);
  const maxNightWindowMin = availableNightMin;
  const seasonalPhase: SeasonalSleepPhase =
    maxNightWindowMin < 360
      ? 'short_summer_night'
      : maxNightWindowMin < targetSleepMin
        ? 'transitional_tight'
        : maxNightWindowMin >= targetSleepMin + 90
          ? 'abundant_winter'
          : 'balanced_equinox';

  const phaseLabelMap: Record<SeasonalSleepPhase, string> = {
    abundant_winter: 'ليل شتوي طويل ومريح',
    balanced_equinox: 'توازن فصلي مثالي',
    transitional_tight: 'ليل انتقالي + قيلولة تعويضية',
    short_summer_night: 'بروتوكول الليل القصير',
  };

  // On the evening axis: a bedtime past midnight is 1440+, never "early this morning". Readers compare it
  // with today's minutes, so it stops at midnight instead of wrapping to a small number.
  const bedAbsMin = bedtimeMin <= wakeMin ? bedtimeMin + 1440 : bedtimeMin;
  const windDownStartMin = Math.min(1440,
    seasonalPhase === 'short_summer_night' || seasonalPhase === 'transitional_tight'
      ? Math.max(maghrib + 15, bedAbsMin - 45)
      : bedAbsMin - 35);

  const nsdrWindowAr =
    qailulahStartMin !== null
      ? `قيلولة تعويضية ${qailulahDurationMin} د الساعة ${formatMinutes12h(qailulahStartMin)} (بعد الظهر وبعيداً عن الشروق والغروب)`
      : solvedMode === 'long_night' && postFajrDurationMin === 0
        ? 'صفر نوم نهاري — نوم ليلي كامل مع ضوء الشروق الصباحي'
        : 'بدون قيلولة';

  const napText = qailulahStartMin !== null ? ` + قيلولة ${qailulahDurationMin} د الساعة ${formatMinutes12h(qailulahStartMin)}` : '';
  const noNapText = napText || ' بدون قيلولة';
  const restLabel = postFajrIsCore ? 'نوم أساسي نهاري' : 'تعويض بعد الفجر';
  const restText = postFajrDurationMin > 0 ? ` + ${restLabel} (${postFajrSleepMin ?? postFajrDurationMin} د)` : '';
  const nightText = coreNightSleepMin > 0
    ? `نوم ليلي (${formatMinutes12h(bedtimeMin)} – ${formatMinutes12h(wakeMin)} · ${formatDurationAr(coreNightSleepMin)})`
    : 'تعذّر النوم الليلي المتصل';
  const protocolSummaryAr =
    solvedMode !== 'long_night' || restText
      ? `${nightText}${restText}${napText}.`
      : seasonalPhase === 'abundant_winter'
        ? `متّسع ليلي مريح (${formatDurationAr(maxNightWindowMin)} متاح) يكفي ${completedCycles} دورات نوم كاملة (${formatDurationAr(coreNightSleepMin)})${noNapText}.`
        : `إيقاع متوازن (${completedCycles} دورات · ${formatDurationAr(coreNightSleepMin)}) من ${formatMinutes12h(bedtimeMin)} حتى ${formatMinutes12h(wakeMin)}${noNapText}.`;

  return {
    phase: seasonalPhase,
    mode: solvedMode,
    phaseLabelAr: phaseLabelMap[seasonalPhase],
    astronomicalNightMin: maxNightWindowMin,
    completedCycles,
    windDownStartMin,
    caffeineCutoffMin,
    nsdrWindowAr,
    protocolSummaryAr,
    postFajrStartMin,
    postFajrEndMin,
    postFajrDurationMin,
    postFajrSleepMin,
    postFajrIsCore,
    coreFeasible,
    coreShortfallMin,
    conflictWarningAr,
  };
}
