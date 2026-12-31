import { formatMinutes12h } from '../prayerEngine';
import { durationForward, formatDurationAr, wrap1440 } from './constants';
import type { toSeasonalPlan } from './seasonalSleep';

export interface SleepPlanCopyInput {
  solvedSleep: ReturnType<typeof toSeasonalPlan>;
  tonightConflictWarningAr?: string | null;
  tomorrowFajrMin: number;
  sunrise: number;
  maghrib: number;
  sleepLatency: number;
  isFastingTomorrow: boolean;
  suhoorStartMin: number | null;
  fastingLeadMin: number;
  /** Wake lead before Fajr on a normal morning. */
  normalWakeLeadMin: number;
}

export interface SleepPlanCopyResult {
  eveningStudyTrimMin: number;
  conflictWarningAr: string | null;
  autoAdaptationProposalAr: string | null;
  sleepAdviceAr: string;
}

export function buildSleepPlanCopy(input: SleepPlanCopyInput): SleepPlanCopyResult {
  const {
    solvedSleep,
    tonightConflictWarningAr,
    tomorrowFajrMin,
    sunrise,
    maghrib,
    sleepLatency,
    isFastingTomorrow,
    suhoorStartMin,
    fastingLeadMin,
    normalWakeLeadMin,
  } = input;
  const bedtimeMin = solvedSleep.bedtimeMin;
  const wakeMin = solvedSleep.wakeTimeMin;
  const {
    postDhuhrNapStartMin: nextNapStartMin,
    postDhuhrNapDurationMin: nextNapDurationMin,
    postFajrStartMin: nextPostFajrStartMin,
    postFajrEndMin: nextPostFajrEndMin,
    postFajrSleepMin: nextPostFajrSleepMin = 0,
    postFajrIsCore: nextPostFajrIsCore,
  } = solvedSleep;

  let eveningStudyTrimMin = 0;
  let conflictWarningAr: string | null = null;
  let autoAdaptationProposalAr: string | null = null;
  let sleepAdviceAr = '';

  const normalWakeMin = wrap1440(tomorrowFajrMin - normalWakeLeadMin);
  const idealNormalBed = wrap1440(normalWakeMin - solvedSleep.targetSleepMin - sleepLatency);
  const restLabelAr = nextPostFajrIsCore ? 'نوم أساسي نهاري' : 'تعويض بعد الفجر';
  const restText = nextPostFajrSleepMin > 0 ? ` + ${restLabelAr} (${nextPostFajrSleepMin} د)` : '';

  if (solvedSleep.mode === 'long_night') {
    if (isFastingTomorrow && suhoorStartMin !== null) {
      const shiftEarlier = durationForward(bedtimeMin, idealNormalBed);
      eveningStudyTrimMin =
        shiftEarlier > 0 && shiftEarlier < 180
          ? shiftEarlier
          : Math.max(0, fastingLeadMin - normalWakeLeadMin);
      autoAdaptationProposalAr = `ليلة سحور غداً: تقديم النوم الليلي إلى ${formatMinutes12h(bedtimeMin)} وتقليل المذاكرة المسائية تلقائياً بـ ${eveningStudyTrimMin} د حتى تستيقظ للسحور (${formatMinutes12h(suhoorStartMin)}) بـ ${formatDurationAr(solvedSleep.targetSleepMin)} نوم ليلي كامل.`;
      sleepAdviceAr = `نوم ليلي متكامل (${formatDurationAr(solvedSleep.targetSleepMin)}) قبل سحور غداً بـ ${fastingLeadMin} د${nextNapDurationMin > 0 ? '' : ' — بدون قيلولة'}.`;
    } else {
      sleepAdviceAr = `نوم ليلي متكامل (${formatDurationAr(solvedSleep.targetSleepMin)}) يحفظ حضور الفجر والشروق (${formatMinutes12h(sunrise)}) والغروب (${formatMinutes12h(maghrib)}).`;
    }
  } else if (solvedSleep.mode === 'medium_night') {
    eveningStudyTrimMin = Math.min(180, Math.max(45, solvedSleep.deficitMin + 30));
    conflictWarningAr = `الليل الفلكي بين العشاء و${suhoorStartMin !== null ? 'السحور' : 'الفجر'} هو ${formatDurationAr(solvedSleep.availableNightMin)} (أقل من هدف ${formatDurationAr(solvedSleep.targetSleepMin)} بـ ${formatDurationAr(solvedSleep.deficitMin)}). تم تثبيت النوم عند ${formatMinutes12h(bedtimeMin)}${nextNapDurationMin > 0 ? ` مع قيلولة تعويضية (${nextNapDurationMin} د)` : ''}.`;
    autoAdaptationProposalAr = nextNapStartMin !== null
      ? `تمت جدولة قيلولة تعويضية (${formatMinutes12h(nextNapStartMin)} · ${nextNapDurationMin} د) دون المساس بضوء الشروق أو الغروب.`
      : null;
    sleepAdviceAr = `نوم ليلي (${formatDurationAr(solvedSleep.nightSleepMin)})${restText}${nextNapStartMin !== null ? ` + قيلولة (${nextNapDurationMin} د الساعة ${formatMinutes12h(nextNapStartMin)})` : ''}.`;
  } else {
    eveningStudyTrimMin = Math.min(180, Math.max(60, solvedSleep.deficitMin + 30));
    const napText = nextNapDurationMin > 0 ? ` + قيلولة ${nextNapDurationMin} د` : '';
    conflictWarningAr = `الليل القصير (${formatDurationAr(solvedSleep.availableNightMin)})${restText}${napText}.`;
    autoAdaptationProposalAr = `بروتوكول الليل القصير: نوم ليلي (${formatMinutes12h(bedtimeMin)} – ${formatMinutes12h(wakeMin)})${nextPostFajrStartMin !== null && nextPostFajrEndMin !== null ? ` + ${restLabelAr} (${formatMinutes12h(nextPostFajrStartMin)} – ${formatMinutes12h(nextPostFajrEndMin)})` : ''}${napText}.`;
    sleepAdviceAr = `نوم ليلي (${formatDurationAr(solvedSleep.nightSleepMin)})${restText}${napText}.`;
  }
  if (tonightConflictWarningAr) {
    conflictWarningAr = [conflictWarningAr, tonightConflictWarningAr].filter(Boolean).join(' ');
  }

  return { eveningStudyTrimMin, conflictWarningAr, autoAdaptationProposalAr, sleepAdviceAr };
}

export interface SleepDebtRecoveryInput {
  rawSleepDebtMinutes?: number;
  bedRealMin: number;
  earliestContinuousBedRealMin: number;
  availableNightMin: number;
  bedtimeMin: number;
  eveningStudyTrimMin: number;
  eveWall: (realMin: number) => number;
}

export interface SleepDebtRecoveryResult {
  sleepDebtMinutes: number;
  nightlyRecoveryMin: number;
  bedRealMin: number;
  bedtimeMin: number;
  eveningStudyTrimMin: number;
  sleepDebtPlanAr: string | null;
}

export function applySleepDebtRecovery(input: SleepDebtRecoveryInput): SleepDebtRecoveryResult {
  const sleepDebtMinutes = Math.max(0, Math.min(480, Math.round(input.rawSleepDebtMinutes || 0)));
  let nightlyRecoveryMin = 0;
  let sleepDebtPlanAr: string | null = null;
  let bedRealMin = input.bedRealMin;
  let bedtimeMin = input.bedtimeMin;
  let eveningStudyTrimMin = input.eveningStudyTrimMin;

  if (sleepDebtMinutes > 0) {
    const desiredRecovery =
      sleepDebtMinutes <= 30
        ? sleepDebtMinutes
        : Math.min(45, Math.max(15, Math.ceil(sleepDebtMinutes / 2 / 15) * 15));
    const availableEarlierSlack = Math.max(0, bedRealMin - input.earliestContinuousBedRealMin);
    const maxPull = input.availableNightMin > 0 && availableEarlierSlack <= 360 ? availableEarlierSlack : 0;
    nightlyRecoveryMin = Math.min(desiredRecovery, maxPull);

    if (nightlyRecoveryMin >= 10) {
      bedRealMin -= nightlyRecoveryMin;
      bedtimeMin = wrap1440(input.eveWall(bedRealMin));
      eveningStudyTrimMin += nightlyRecoveryMin;
      const remainingAfterTonight = Math.max(0, sleepDebtMinutes - nightlyRecoveryMin);
      sleepDebtPlanAr =
        remainingAfterTonight > 0
          ? `تم تقديم نوم الليلة تلقائياً بـ ${nightlyRecoveryMin} د (إلى ${formatMinutes12h(bedtimeMin)}) لتعويض جزء من العجز، وسيتبقى ${formatDurationAr(remainingAfterTonight)} لليلة التالية.`
          : `تم تقديم نوم الليلة تلقائياً بـ ${nightlyRecoveryMin} د (إلى ${formatMinutes12h(bedtimeMin)}) لتسديد كامل العجز والعودة لتوازنك غداً.`;
    } else {
      nightlyRecoveryMin = 0;
      sleepDebtPlanAr = `موعد النوم بالفعل عند الحد الأبكر (${formatMinutes12h(bedtimeMin)}) — راقب القيلولة التعويضية بعد الظهر.`;
    }
  }

  return { sleepDebtMinutes, nightlyRecoveryMin, bedRealMin, bedtimeMin, eveningStudyTrimMin, sleepDebtPlanAr };
}
