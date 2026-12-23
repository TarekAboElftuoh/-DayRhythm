import { normalizePhrase } from '../egyptian/normalize';
import { HELP, renderHelp, REWARD } from '../local/appHelpKb';
import { withoutWhen } from '../local/localWhen';

const FIELDS = /(?:^| )(?:(?:قولي|قوللي|عرفني|ايه|اي|ما هي) (?:هي )?(?:ال)?(?:تفاصيل|بيانات|حقول|معلومات)|(?:التفاصيل|البيانات|الحقول) (?:ايه|اللي)|محتاج(?:ها|ه)? (?:مني )?ايه|اللي (?:انت )?محتاجها|تعرف تحط ايه)(?= |$)/u;
const CAPABILITY = /^(?:(?:طب|طيب|هو|انت|هل|قولي|لو سمحت) )*(?:لو (?!سمحت )|(?:ه?تقدر|بتقدر|اقدر|ينفع|بتعرف|تعرف|هتضيف|هضيف|ممكن اعرف|ممكن تربط)(?: |$))/u;
const HOW = /^(?:ازاي |هل |ممكن ا)(?:ا|ن|ت)?(?:ضيف|ضف|ربط|سجل|عدل|غير|حط|ظبط|شغل|عمل)(?: |$)|^ازاي ابدا | (?:ازاي|ينفع|ممكن)$/u;
/** «العادة بتتربط بالصلاة» asks how the app works, whichever word opens it. */
const LINKS = /(?:^| )ب?تتربط(?= |$)|(?:^| )بتربط(?= |$)/u;
const LIST = /(?:^| )(?:وريني|توريني|تعرض|اشوف|اعرض|فاضل)(?= |$)|^(?:ممكن اعرف|تقدر تقولي) (?:عاداتي?|مهامي|مواعيدي|ادويتي|عندي|ميعاد الصلاه|مواقيت الصلاه)(?= |$)/u;
const PRAYER = /(?:^| )ب?(?:ال)?(?:صلاه|صلوات|اذان|فجر|ظهر|ضهر|عصر|مغرب|عشا|عشاء)(?= |$)/u;
const LOCKED = renderHelp('prayer');

const TOPICS: ReadonlyArray<[keyof typeof HELP, string]> = [
  ['habits', 'عاده|عادات|عاداتي|عادتي'],
  ['tasks', 'مهمه|مهام|مهامي|تاسك|تاسكات'],
  ['alarms', 'منبه|منبهات|تنبيه|تنبيهات|تذكير|صحيني|تصحيني'],
  ['events', 'حدث|احداث|اجتماع|اجتماعات|تقويم|ميعاد|معاد|موعد|مواعيد'],
  ['meds', 'دوا|دواء|ادويه|علاج|جرعه|جرعات|مكمل'],
  ['focus', 'تركيز|بومودورو|تايمر'],
  ['settings', 'اعدادات|اعداد|نوم'],
  ['shield', 'درع'],
  ['activities', 'هوايه|هوايات|نشاط|انشطه'],
  ['memory', 'ذاكره|ذاكرتك|افتكر|تفتكر'],
  ['water', 'ميه|مياه|مايه|ماء|كوبايه|كوبايات'],
];
const rules = TOPICS.map(([topic, words]) => ({
  topic, match: new RegExp('(?:^| )(?:ب|ل|و)?(?:ال|لل)?(?:' + words + ')(?= |$)', 'u'),
}));

/** «تقدر تضيف مهمة أكلم أحمد بكرة» is a polite command: a real name and a day or time are both there. */
const POLITE = /^(?:(?:طب|طيب|هو|انت|لو|تقدر|هتقدر|بتقدر|ممكن|ينفع) )+(?:ت|ا)?(?:ضيف|ضف|اضف|سجل|اعمل)(?:لي)? (?:مهمه|تاسك|عاده|دوا|دواء|ميعاد|معاد|موعد|حدث) (.+)$/u;
const FEATURE = /^(?:ب|ل|مع |في |من |متكرر|مرتبط|جديد|بعد |قبل |كل |لها |ليها |و[اتن])/u;
const POLITE_REMINDER = /^(?:(?:طب|طيب|هو|انت|لو|تقدر|هتقدر|بتقدر|ممكن|ينفع) )+ت?(?:صحيني|فكرني) .*(?:الساعه|ساعه) \S+/u;
function isConcrete(text: string, clean: string): boolean {
  if (/[؟?]/u.test(text)) return false;
  if (POLITE_REMINDER.test(clean)) return true;
  const rest = POLITE.exec(clean)?.[1];
  if (!rest || FEATURE.test(rest)) return false;
  const name = withoutWhen(rest);
  return name !== rest && !invalidTitle(name);
}

function normalized(text: string): string {
  return normalizePhrase(text).replace(/ة/gu, 'ه').replace(/(?:^| )ب /gu, ' ب').trim()
    .replace(/(^| )ال /gu, '$1اللي ').replace(/محتجها/gu, 'محتاجها');
}

/** A polite concrete request still belongs to the command parser. */
export function inquiryReply(text: string): string | undefined {
  const clean = normalized(text);
  if (/^(?:ايه (?:موضوع )?|يعني ايه )?(?:ال)?مكافاه(?: دا| ده| دي| ايه)?$/u.test(clean)) return REWARD;
  const fields = FIELDS.test(clean);
  if (!fields && !CAPABILITY.test(clean) && !HOW.test(clean) && !LINKS.test(clean)) return undefined;
  if (!fields && (LIST.test(clean) || isConcrete(text, clean))) return undefined;
  if (!fields && /^(?:هل )?(?:ينفع|اقدر|ممكن) (?:اخد|اشرب|اتناول)(?= |$)/u.test(clean)) return undefined;

  // Prefer the first named item, e.g. «ميعاد الدوا» after «ضيف دوا».
  const topic = rules.map((rule) => ({ ...rule, at: clean.search(rule.match) }))
    .filter(({ at }) => at >= 0).sort((a, b) => a.at - b.at)[0];
  const prayer = PRAYER.test(clean);
  if (/(?:^| )(?:ال)?(?:موقع|موقعي|مدينه|مواقيت|صمت)(?= |$)/u.test(clean) || (prayer && (!topic || /(?:ميعاد|معاد|موعد|مده|وقت) (?:ال)?صلاه/u.test(clean) && topic.topic !== 'habits'))) return LOCKED;
  if (!topic) return fields || /(?:^| )(?:ه?تضيف|اضيف|تربط|تسجل|تعدل)(?= |$)/u.test(clean) ? 'تقصد تفاصيل إيه؟ عادة ولا مهمة ولا ميعاد ولا حاجة تانية؟' : undefined;
  if (prayer && /اعدادات/u.test(clean)) return LOCKED;
  if (topic.topic !== 'habits') return renderHelp(topic.topic);
  if (/مكافاه/u.test(clean)) return `${REWARD}\nمثال: ${HELP.habits.example}`;
  if (!prayer) return renderHelp('habits');
  const unsupported = /قبل (?:صلاه )?(?:ال)?(?:فجر|ظهر|ضهر|عصر|عشا|عشاء)(?= |$)/u.test(clean);
  return (unsupported ? 'التوقيت ده مش متاح. ' : '') + renderHelp('habit_prayer_link');
}

export function missingName(text: string): string | undefined {
  const match = /^(?:(?:ممكن|عايز|عايزك|عاوز|عاوزك|محتاج|يلا|لو سمحت|من فضلك) )*(?:ت?ضيف|اضف|اضيف|ت?عمل|اعمل|ت?سجل|ت?حط)(?:لي| لي)? (?:ال)?(عاده|مهمه|تاسك|دوا|دواء|علاج|ميعاد|موعد|معاد|حدث|منبه|تنبيه)(?: جديده?)?(?: لو سمحت| من فضلك)?$/u.exec(normalized(text));
  if (!match) return undefined;
  if (/منبه|تنبيه/u.test(match[1])) return 'محتاج أعرف الساعة كام، الصبح ولا بالليل؟';
  const name = /عاده/u.test(match[1]) ? 'العادة' : /مهمه|تاسك/u.test(match[1]) ? 'المهمة' : /دوا|علاج/u.test(match[1]) ? 'الدوا' : 'الميعاد';
  return `محتاج أعرف اسم ${name} إيه؟`;
}

export function invalidTitle(title: string): boolean {
  const clean = normalized(title);
  return !clean || FIELDS.test(clean) || CAPABILITY.test(clean) || HOW.test(clean)
    || /^(?:ايه|هل|ازاي|امتي|ليه|مين|قولي|ممكن تضيف)(?= |$)/u.test(clean)
    || /^(?:ممكن تضيف|ضيف|اضف|هتضيف|قولي التفاصيل|ايه التفاصيل|تضيف|لو تقدر|مهمه|عاده|دوا|دواء|حدث|جديده?)$/u.test(clean)
    || /^(?:ممكن )?(?:ت?ضيف|اضف|سجل|اعمل) (?:عاده|مهمه|دوا|دواء|حدث|منبه|ميعاد)(?= |$)/u.test(clean);
}
