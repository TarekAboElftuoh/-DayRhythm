/**
 * Settings the local model may propose. The full schema is far too long for a 4096-token window, so each
 * message is offered only the few keys its own words point to.
 */
import { getAction } from '../registry';
import { keywords } from './localText';

/** Prayer times and prayer windows are never an AI decision; moving the location would shift them too. */
export const PROTECTED_SETTINGS: ReadonlySet<string> = new Set([
  'adhanMinutes', 'prayerDurations', 'prayerSilenceMinutes', 'fajrSilenceMinutes',
  'currentCityName', 'currentTimeZone', 'currentLat', 'currentLng', 'autoLocationSync',
]);

/** Diff rows use dotted keys such as `prayerDurations.fajr`. */
export const isProtectedSetting = (key: string): boolean => PROTECTED_SETTINGS.has(key.split('.')[0]);

/** key: what it is (shown to the model) | more words people use for it (matching only). */
const KEYS: Record<string, string> = {
  bedtime24: 'وقت النوم HH:MM|انام ميعاد معاد نومي',
  sleepTargetHours: 'هدف ساعات النوم|انام نومي',
  wakeLeadBeforeFajrMinutes: 'دقائق الصحيان قبل الفجر|اصحي استيقاظ',
  suhoorLeadMinutes: 'دقائق السحور قبل الفجر|سحوري',
  sleepStrategy: 'نظام النوم|قيلوله استراتيجيه',
  sleepDebtMinutes: 'رصيد النوم الناقص بالدقائق|تعويض',
  enableWakeAlarm: 'منبه الصحيان اليومي|استيقاظ اصحي',
  workDayNapPolicy: 'قيلولة أيام الشغل|',
  sunnahNapMin: 'قيلولة السنة 0 أو 20|القيلوله',
  addFastingDays: 'إضافة أيام صيام 0=الأحد..6=السبت|اصوم صوم هصوم بصوم',
  removeFastingDays: 'إزالة أيام صيام 0=الأحد..6=السبت|اصوم صوم افطر',
  fastingMonThu: 'صيام الاتنين والخميس|اصوم صوم الاثنين',
  fastingWhiteDays: 'صيام الأيام البيض|اصوم صوم البيض',
  fastingOverride: 'صيام النهارده fasting أو normal أو auto|صايم فاطر مفطر هصوم',
  dailyWaterTargetLiters: 'هدف المية باللتر|مياه لتر اشرب',
  dailyWaterTargetMl: 'هدف المية بالملي|مياه ملي اشرب',
  cupSizeMl: 'حجم الكوباية بالملي|كوبايه كوب الكوب كوبايتي',
  waterRemindersEnabled: 'تنبيهات المية|مياه تذكير تنبيه',
  weightKg: 'الوزن بالكيلو|وزني كيلو',
  heightCm: 'الطول بالسنتي|طولي سم',
  adhanLeadMinutes: 'دقائق التنبيه قبل الأذان|اذان الصلاه تنبيه',
  adhanSoundInSilent: 'صوت الأذان في الوضع الصامت|اذان صامت',
  includePrayerAnchors: 'ظهور الصلوات في التنبيهات الحية|صلاه',
  oneTimeSilenceMinutes: 'صمت صلاة لمرة واحدة بالدقائق|الصلاه سكوت',
  oneTimeSilenceDateKey: 'يوم الصمت المؤقت YYYY-MM-DD|',
  sanctuarySilenceMode: 'طريقة صمت الصلاة والنوم|الحرم الصوتي صمت',
  cancelActiveSanctuaryEarly: 'إنهاء الصمت الشغال دلوقتي|الحرم الصوتي',
  sanctuaryOverrideMinutes: 'تجاوز الصمت كام دقيقة|الحرم الصوتي',
  defaultSnoozeMinutes: 'مدة الغفوة 5 أو 10 أو 15|تاجيل سنوز غفوه',
  soundRepeats: 'عدد مرات تكرار الصوت لكل نوع|رنات تكرار مرات الرنه',
  ringPauseSeconds: 'ثواني بين الرنات 1-6|رنات',
  vibrateSoundFamilies: 'تنبيهات ليها صوت وقت الاهتزاز|اهتزاز',
  quietMode: 'وضع الهدوء: mute_audio أو vibrate_only أو silent_all أو normal|هدوء صامت سايلنت اهتزاز الصوت كتم اسكت',
  quietModeMinutes: 'مدة وضع الهدوء بالدقائق|هدوء صامت سايلنت',
  meetingMode: 'وضع الاجتماع|ميتنج',
  meetingModeMinutes: 'مدة وضع الاجتماع بالدقائق|ميتنج',
  phoneChargeLimitPct: 'حد شحن البطارية 50-100|الشحن بطاريه بطاريتي موبايل',
  chargeAlertEnabled: 'تنبيه الشحن|بطاريه الشاحن',
  chargeAlertKeepUntilUnplugged: 'يفضل يرن لحد ما أفصل الشاحن|الشحن',
  travelState: 'وضع السفر: active و returnDate YYYY-MM-DD|مسافر سفري',
  habitPause: 'إيقاف مؤقت لكل العادات|عاداتي عاده تعبان عيان مريض',
  lowEnergyDateKey: 'يوم هادي YYYY-MM-DD أو فاضي لإيقافه|هادئ طاقه مرهق تعبان',
  sunMode: 'المظهر الفاتح true أو الغامق false|نهاري ليلي ثيم داكن مظهر فاتح غامق اسود ابيض',
  language: 'لغة التطبيق ar أو en|انجليزي عربي اللغه',
  capsuleOrientation: 'اتجاه الكبسولة|الكبسوله',
  capsuleSize: 'حجم الكبسولة|الكبسوله',
  liveAlertsEnabled: 'التنبيهات الحية|حيه لايف',
  liveAlertsLeadMinutes: 'التنبيهات الحية قبلها بكام دقيقة|حيه لايف',
  liveAlertsAlwaysOn: 'التنبيهات الحية ظاهرة دايمًا|حيه لايف',
  liveAlertsShowCharging: 'ظهور الشحن في التنبيهات الحية|حيه لايف',
  persistentCountdownNotif: 'إشعار العد التنازلي الثابت|تنازلي',
  timelineView: 'شكل الجدول grid أو list|الجدول قايمه شبكه عرض',
  showSystemEvents: 'إظهار أحداث النظام في الجدول|',
  sunlightSettings: 'إعدادات جلسات الشمس|شمس الشمس',
  workEnabled: 'مواعيد شغل ثابتة|شغلي دوام وظيفه',
  workStart24: 'بداية الشغل HH:MM|شغلي دوام',
  workEnd24: 'نهاية الشغل HH:MM|شغلي دوام',
  workDays: 'أيام الشغل كلها 0=الأحد..6=السبت|شغلي دوام اجازتي',
  careerTrack: 'المجال المهني|مهنتي شغلانتي وظيفتي مجالي',
  personalNotes: 'ملاحظات شخصية دائمة|',
  medicationFastingPolicies: 'ميعاد الدوا وقت الصيام|دوا فيتامين مكمل',
};

/** Words too common to point at a setting on their own. */
const WEAK = new Set(['قبل', 'بعد', 'وقت', 'ايام', 'يوم', 'حد', 'هدف', 'كام', 'دقيقه', 'دقايق', 'دقائق', 'بالدقائق', 'لمره', 'واحده', 'عدد', 'لكل', 'نوع', 'كل', 'مده',
  'مرات', 'ظهور', 'اضافه', 'ازاله', 'انهاء', 'شكل', 'يفضل', 'لحد', 'ما', 'ظاهره', 'مؤقت', 'لها', 'ليها', 'بين', 'وقتي', 'دلوقتي', 'نهارده', 'شغال', 'فاضي', 'سنه', 'جدول', 'فجر', 'اجتماع', 'خميس', 'اتنين', 'اظهار', 'true', 'false', 'hh', 'mm', 'yyyy', 'dd', 'active', 'normal', 'auto']);
const index = Object.entries(KEYS).map(([key, text]) => ({ key, words: new Set(keywords(text).filter((word) => !WEAK.has(word) && !/^\d+$/.test(word))) }));
const MAX_KEYS = 8;

const CHANGE = /(?:^| )(?:و|ف)?(?:ممكن )?(?:ت)?(?:خلي|خليه|خليها|غير|غيري|ظبط|اظبط|اضبط|عدل|فعل|شغل|وقف|اوقف|اقفل|قفل|زود|زوّد|قلل|حدث|اعمل|حط|الغي|لغي|رجع|انهي|سكت|كتم|ضيف|شيل)(?:لي|لى)?(?= |$)|(?:^| )(?:وزني|طولي|وضع|بقي|بقيت|هصوم|صايم|مسافر|اعدادات|اعداد)(?= |$)/u;

/** Settings the message names, best match first. */
export function namedSettings(text: string): string[] {
  const said = keywords(text);
  return index.map(({ key, words }) => ({ key, score: said.filter((word) => words.has(word)).length }))
    .filter(({ score }) => score > 0).sort((a, b) => b.score - a.score).slice(0, MAX_KEYS).map(({ key }) => key);
}

/** The settings a change request is about; empty when the message is not one. */
export const settingsFor = (text: string, normalized: string): string[] => CHANGE.test(normalized) ? namedSettings(text) : [];

export const settingLabel = (key: string): string => KEYS[key]?.split('|')[0] ?? key;

type Node = { type?: string; properties?: Record<string, Node> } & Record<string, unknown>;
const patchOf = (tool: string): Record<string, Node> => {
  const schema = getAction(tool)?.schema as Node | undefined;
  return (schema?.properties?.patch?.properties ?? schema?.properties ?? {}) as Record<string, Node>;
};

/** Both settings tools as one flat list, without the protected keys. */
export function localSettingsProperties(keys?: readonly string[]): Record<string, Node> {
  const { summaryAr: _summary, ...profile } = patchOf('propose_profile_updates');
  const all = { ...profile, ...patchOf('update_app_settings') };
  return Object.fromEntries(Object.entries(all).flatMap(([key, node]) => {
    if (PROTECTED_SETTINGS.has(key) || (keys && !keys.includes(key))) return [];
    if (key !== 'travelState') return [[key, node]];
    const { active, durationMode, returnDate } = node.properties ?? {};
    return [[key, { ...node, properties: { active, durationMode, returnDate } }]];
  }));
}

/** Defence in depth: whatever produced the patch, a protected key never reaches a card. */
export function dropProtected(patch: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(patch).filter(([key]) => !PROTECTED_SETTINGS.has(key)).map(([key, value]) => {
    if (key !== 'travelState' || !value || typeof value !== 'object') return [key, value];
    const { cityName: _c, lat: _a, lng: _b, timeZone: _t, ...rest } = value as Record<string, unknown>;
    return [key, rest];
  }));
}
