import type { SleepNight } from '../rhythm/sleepHabitWindow';
import { resolvePrayerWindows, type PrayerWindowProfile } from '../prayer/prayerWindows';
import { ActiveSanctuaryState, PrayerTimeItem, TaskSoundCategory } from '../../types/dayrhythm';

/** Arabic words may carry و/ف, ب/ل/ك and ال in front; the match never starts inside another word. */
const arabic = (stems: string): RegExp =>
  new RegExp(`(?<![\\p{L}\\p{M}])[وف]?(?:[بك]?ال|لل|[بلك])?(?:${stems})`, 'u');
const english = (words: string): RegExp => new RegExp(`\\b(?:${words})\\b`);

const WORDS = {
  prayer: [arabic('صلا[ةهت]|صلوات|أذان|اذان|فجر|ظهر|عصر|مغرب|جمعة'), english('fajr|dhuhr|asr|maghrib|isha|prayers?')],
  water: [arabic('ماء|مايه|مياه|كوب'), english('water|hydrat\\w*')],
  medication: [arabic('علاج|دواء|فيتامين|يقطين|مكمل|جرعة'), english('med|meds|medical|medicines?|medications?|(?:multi)?vitamins?|supplements?|oil')],
  sleep: [arabic('نوم|سحور|قيلولة|استيقاظ|صحي'), english('sleep\\w*|suhoor|nap|bed|bedtime|wake\\w*')],
  walk: [arabic('مشي|تمشي[ةه]|رياضة|تمرين|جيم'), english('walk\\w*|run|running|workouts?|gym')],
  focus: [arabic('مذاكر|كورس|تطبيق|شغل|عمل'), english('devops|linux|docker|kubernetes|k8s|study\\w*|courses?|coursework|homework|code|coding|work\\w*')],
  meeting: [arabic('اجتماع|مكالمة|مقابلة|لقاء'), english('meetings?|calls?|sync|interviews?')],
};
/** ظهر is also "back": drop back-pain and back-exercise phrases before looking for Dhuhr. */
const BACK_PHRASE = /(?<![\p{L}\p{M}])[وف]?(?:[بك]?ال|لل|[بلك])?(?:ألم|الم|آلام|الام|وجع|أوجاع|اوجاع|تمارين|تمرين)(?:\s+(?:في|فى|أسفل|اسفل|أعلى|اعلى))*\s+(?:[بل])?(?:ال)?ظهر[يهك]?(?:ا)?(?![\p{L}\p{M}])/gu;
const says = (kind: keyof typeof WORDS, text: string): boolean => WORDS[kind].some((re) => re.test(text));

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
    says('prayer', text.replace(BACK_PHRASE, ' '))
  ) {
    return 'prayer';
  }
  if (text.includes('💧') || text.includes('🥤') || says('water', text)) {
    return 'water';
  }
  if (
    text.includes('💊') ||
    text.includes('🩺') ||
    says('medication', text)
  ) {
    return 'medication';
  }
  if (
    text.includes('🌙') ||
    text.includes('😴') ||
    says('sleep', text)
  ) {
    return 'sleep_suhoor';
  }
  if (
    text.includes('🚶') ||
    text.includes('🏃') ||
    text.includes('🏋') ||
    says('walk', text)
  ) {
    return 'walk_health';
  }
  if (
    text.includes('💻') ||
    text.includes('🔥') ||
    text.includes('📚') ||
    says('focus', text)
  ) {
    return 'focus_work';
  }
  if (
    text.includes('🎙') ||
    text.includes('🤝') ||
    text.includes('📞') ||
    says('meeting', text)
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
  /** Today's sleep slices; without them one bed/wake pair stands for both. */
  night?: SleepNight;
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
    night,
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

  // 2. The morning uses today's Suhoor. The evening uses tonight's planned wake.
  const sleepDur = (wakeMin - bedtimeMin + 1440) % 1440;
  const dawnMin = night?.dawnMin ?? wakeMin;
  const morningWakeMin = Math.min(dawnMin, todaySuhoorStartMin ?? dawnMin);
  const isPastMorningWake = nowMin >= morningWakeMin && nowMin < wakeMin;
  const core = night?.coreMin;
  const inCore = core !== undefined && nowMin >= core[0] && nowMin < core[1];
  const asleep = inCore || (night
    ? (nowMin >= night.morningStartMin && nowMin < morningWakeMin) || nowMin >= night.tonightMin
    : sleepDur > 0 && sleepDur < 900 && !isPastMorningWake &&
      isMinuteWithinCircularWindow(nowMin, bedtimeMin, sleepDur));

  // 3. Manual 1-Tap Meeting Mode
  if (meetingActive) {
    return {
      ...(asleep ? { inSleep: true } : {}),
      type: 'meeting',
      labelAr: meetingMuteFully
        ? 'وضع الاجتماع نشط · كتم تام مع حفظ الإشعارات'
        : 'وضع الاجتماع نشط · صامت مع اهتزاز وحفظ الإشعارات',
      vibrateOnly: !meetingMuteFully,
    };
  }

  if (asleep) {
    return {
      type: 'sleep',
      labelAr: 'وقت النوم · كتم تام للصوت مع حفظ الإشعارات',
      endsAtMin: inCore ? core[1] : nowMin < (night ? morningWakeMin : wakeMin) ? morningWakeMin : wakeMin,
      vibrateOnly: false,
    };
  }

  return {
    type: 'none',
    labelAr: '',
    vibrateOnly: false,
  };
}

