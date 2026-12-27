import { resolvePrayerWindows, type PrayerWindowProfile } from '../prayer/prayerWindows';
import { ActiveSanctuaryState, PrayerTimeItem, TaskSoundCategory } from '../../types/dayrhythm';

export const TASK_SOUND_META: Record<
  TaskSoundCategory,
  { labelAr: string; icon: string; descAr: string }
> = {
  prayer: {
    labelAr: 'أذان وصلاة',
    icon: '🕌',
    descAr: 'طرقة خشبية هادئة قبل الأذان',
  },
  water: {
    labelAr: 'شرب الماء',
    icon: '💧',
    descAr: 'صوت قطرة ماء حقيقية',
  },
  medication: {
    labelAr: 'علاج ومكمل',
    icon: '💊',
    descAr: 'خشخشة حبوب في زجاجة دواء',
  },
  focus_work: {
    labelAr: 'مذاكرة / عمل',
    icon: '💻',
    descAr: 'نقرة مفتاح لوحة مفاتيح ميكانيكية',
  },
  pomodoro: {
    labelAr: 'بومودورو (التركيز والاستراحة)',
    icon: '🍅',
    descAr: 'تكتكة مؤقت مطبخ عند انتهاء الجلسة',
  },
  walk_health: {
    labelAr: 'مشي وحركة وعادات',
    icon: '🚶',
    descAr: 'وقع خطوات على الحصى',
  },
  sleep_suhoor: {
    labelAr: 'نوم وسحور واستيقاظ',
    icon: '🌙',
    descAr: 'حفيف قماش ناعم وقت النوم',
  },
  meeting_event: {
    labelAr: 'موعد واجتماع',
    icon: '📅',
    descAr: 'طرقتان خفيفتان على الباب',
  },
  general: {
    labelAr: 'مهمة عامة',
    icon: '🗂️',
    descAr: 'إغلاق درج خشبي هادئ',
  },
};

export function classifyTaskSound(
  title: string,
  emojiPair = '',
  isAnchor = false
): TaskSoundCategory {
  const text = `${emojiPair} ${title}`.toLowerCase();
  // "عشاء" alone is dinner; only "العشاء" with no meal wording is the Isha prayer.
  const isMeal = /وجبة|وجبه|طعام|أكل|اكل|dinner|🍽|🥗|🍲/.test(text);
  if (
    isAnchor ||
    text.includes('🕌') ||
    (!isMeal && text.includes('العشاء')) ||
    /صلا|أذان|اذان|فجر|ظهر|عصر|مغرب|جمعة|fajr|dhuhr|asr|maghrib|isha|prayer/.test(
      text
    )
  ) {
    return 'prayer';
  }
  if (text.includes('💧') || text.includes('🥤') || /ماء|مايه|مياه|كوب|water|hydrat/.test(text)) {
    return 'water';
  }
  if (
    text.includes('💊') ||
    text.includes('🩺') ||
    /علاج|دواء|فيتامين|يقطين|مكمل|جرعة|vitamin|med|supplement|oil/.test(text)
  ) {
    return 'medication';
  }
  if (
    text.includes('🌙') ||
    text.includes('😴') ||
    /نوم|سحور|قيلولة|استيقاظ|صحي|sleep|suhoor|nap|bed|wake/.test(text)
  ) {
    return 'sleep_suhoor';
  }
  if (
    text.includes('🚶') ||
    text.includes('🏃') ||
    text.includes('🏋') ||
    /مشي|رياضة|تمرين|جيم|walk|run|workout|gym/.test(text)
  ) {
    return 'walk_health';
  }
  if (
    text.includes('💻') ||
    text.includes('🔥') ||
    text.includes('📚') ||
    /مذاكر|كورس|تطبيق|شغل|عمل|devops|linux|docker|kubernetes|k8s|study|course|code|work/.test(
      text
    )
  ) {
    return 'focus_work';
  }
  if (
    text.includes('🎙') ||
    text.includes('🤝') ||
    text.includes('📞') ||
    /اجتماع|مكالمة|مقابلة|لقاء|meeting|call|sync|interview/.test(text)
  ) {
    return 'meeting_event';
  }
  return 'general';
}

function isMinuteWithinCircularWindow(
  nowMin: number,
  startMin: number,
  durationMin: number
): boolean {
  const n = ((nowMin % 1440) + 1440) % 1440;
  const s = ((startMin % 1440) + 1440) % 1440;
  const diff = (n - s + 1440) % 1440;
  return diff >= 0 && diff < durationMin;
}

export function evaluateAudioSanctuary(params: {
  nowMin: number;
  prayers: PrayerTimeItem[];
  bedtimeMin: number;
  wakeMin: number;
  todaySuhoorStartMin?: number | null;
  prayerProfile: PrayerWindowProfile;
  oneTimeSilenceMinutes?: number;
  meetingActive: boolean;
  /** true = fully silent (no vibration either), false/undefined = silent with vibration. */
  meetingMuteFully?: boolean;
  /** Real weekday (0=Sun) of today; Friday uses the Jumu'ah duration. */
  weekday?: number;
}): ActiveSanctuaryState {
  const {
    nowMin,
    prayers,
    bedtimeMin,
    wakeMin,
    todaySuhoorStartMin,
    prayerProfile,
    oneTimeSilenceMinutes = 0,
    meetingActive,
    meetingMuteFully = false,
    weekday,
  } = params;

  // 1. Automatic Prayer Silence Sanctuary (starts at actual Adhan time, AFTER the -3m pre-Adhan call)
  for (const { prayer: p, durationMin: baseDuration } of resolvePrayerWindows(prayers, prayerProfile, weekday)) {
    const silenceDuration =
      oneTimeSilenceMinutes >= 5 && oneTimeSilenceMinutes <= 120
        ? oneTimeSilenceMinutes
        : baseDuration;

    if (isMinuteWithinCircularWindow(nowMin, p.adhanMinutes, silenceDuration)) {
      return {
        type: 'prayer',
        labelAr: `صامت تلقائياً · وقت صلاة ${p.nameAr} (${silenceDuration} د${oneTimeSilenceMinutes >= 5 ? ' · تعديل مؤقت' : ''})`,
        endsAtMin: (p.adhanMinutes + silenceDuration) % 1440,
        vibrateOnly: true,
      };
    }
  }

  // 2. Manual 1-Tap Meeting Mode
  if (meetingActive) {
    return {
      type: 'meeting',
      labelAr: meetingMuteFully
        ? 'وضع الاجتماع نشط · كتم تام مع حفظ الإشعارات'
        : 'وضع الاجتماع نشط · صامت مع اهتزاز وحفظ الإشعارات',
      vibrateOnly: !meetingMuteFully,
    };
  }

  // 3. The morning uses today's Suhoor. The evening uses tonight's planned wake.
  const sleepDur = (wakeMin - bedtimeMin + 1440) % 1440;
  const morningWakeMin = Math.min(wakeMin, todaySuhoorStartMin ?? wakeMin);
  const isPastMorningWake = nowMin >= morningWakeMin && nowMin < wakeMin;
  if (
    sleepDur > 0 && sleepDur < 900 && !isPastMorningWake &&
    isMinuteWithinCircularWindow(nowMin, bedtimeMin, sleepDur)
  ) {
    return {
      type: 'sleep',
      labelAr: 'وقت النوم · كتم تام للصوت مع حفظ الإشعارات',
      endsAtMin: nowMin < wakeMin ? morningWakeMin : wakeMin,
      vibrateOnly: false,
    };
  }

  return {
    type: 'none',
    labelAr: '',
    vibrateOnly: false,
  };
}

