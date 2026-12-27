import { normalizePhrase } from './egyptian/normalize';

/** Where a chat message goes: app control and talk, web facts, or nearby places. */
export type AssistantLane = 'chat' | 'search' | 'maps';

/** Whole words in normalized spelling (ه for ة, ي for ى, no hamza), with the usual joined prefixes. */
const words = (list: string) => new RegExp(`(?:^| )(?:و|ف|ب|ل)?(?:ال|لل)?(?:${list})(?= |$)`, 'u');

/** Commands on the user's own data. Only the chat lane has tools for these. */
const ACTION = new RegExp(
  '(?:^| )(?:و|ف)?(?:ا|ت|ن|ي)?(?:ضيف|ضف|اضف|اضافه|حط|احجز|حجز|سجل|شيل|احذف|حذف|امسح|مسح|الغي|لغي|عدل|غير|انقل|نقل|اجل|رحل|زحلق|' +
  'فكر|ذكر|نبه|رتب|نظم|جدول|شغل|اقفل|اكتب|علم|زود|ابدا|ابتدي|وقف|كمل|راجع|افحص|حدث|خلي|remind|schedule|add|delete|cancel)' +
  '(?:لي|ني|ه|ها|هم|هولي|هالي|لنا|يه|يها)?(?= |$)', 'u');
const PERSONAL = words(
  'جدولي|مواعيدي|ميعادي|مهامي|مهمه|مهام|تقويم|كالندر|ذاكره|ذاكرتي|فاكره|فاكرها|علاجي|علاجاتي|ادويتي|دوايا|دوائي|جرعاتي|جرعتي|' +
  'اجتماع|مقابله|ميتنج|يومي|نومي|عاداتي|اعداداتي|اعدادات|بتاعي|بتاعتي|بتوعي|سجلي|مسجل|مسجله|مسجلها|صلواتي|صلاتي|جدول الادويه',
);

const PLACE = words(
  'مسجد|مساجد|جامع|جوامع|زاويه|صيدليه|صيدليات|مطعم|مطاعم|كافيه|كافيهات|قهوه|قهاوي|مستشفي|مستشفيات|عياده|عيادات|معمل|' +
  'بنزينه|بنزينات|محطه|سوبر ماركت|سوبرماركت|بقاله|مخبز|فرن|بنك|بنوك|مول|مولات|جيم|حديقه|حدايق|حدائق|نادي|محل|محلات|فندق|فنادق|' +
  'مكان|اماكن|atm|mosque|pharmacy|restaurant|cafe|hospital',
);
const NEAR = words(
  'اقرب|قريب|قريبه|قريبين|قرب|بقرب|بالقرب|جنبي|جمبي|حواليا|حولي|حوالينا|ناحيتي|موقعي|طريقي|هنا|فين|nearest|nearby|near',
);
/** "Nearest time/slot" is about the schedule, not a place. */
const TIME_NOUN = words('وقت|ميعاد|معاد|موعد|اذان|فراغ');

const ASK_WEB = /^(?:(?:ممكن|عايز|عاوز|عايزك|عاوزك) )?(?:ت|ا)?(?:ابحث|بحث|دور|دورلي|سيرش|جوجل|search|google)(?:لي)?(?: (?:لي|في|علي) (?:النت|الانترنت|الويب|جوجل))?(?: (?:عن|علي|for|about))? \S/u;
const WEB = words('النت|انترنت|ويب|جوجل|google|online');
const LIVE = words(
  'سعر|اسعار|بكام|دولار|بورصه|تعريف|معني|price|news|meaning',
);
/** "ايه الاخبار" is a greeting and "اخبار الميه ايه" is about the user. */
const NEWS = words('اخبار');
const WHAT = words('ايه');
const ASKS = /(?:^| )(?:ايه|اي|ما|ماهو|ماهي|مين|ازاي|كيف|ليه|لماذا|هل|كام|افضل|احسن|انسب|what|who|why|how|best)(?= |$)/u;
/** Search only when the message also asks something: "عندي ماتش الساعة 8" is an appointment. */
const TOPIC = words(
  'علاج|علاجات|اعراض|اسباب|سبب|فوائد|فوايد|فايده|فائده|اضرار|مخاطر|اثار|تشخيص|وقايه|' +
  'فيتامين|فيتامينات|مكمل|مكملات|مغنيسيوم|حديد|اوميجا|بنادول|باراسيتامول|مضاد|حيوي|سعرات|ماتش|مباراه|عاصمه|رئيس|treatment|symptoms|causes|benefits|vitamin',
);
/** "هل أخدت الحديد؟" asks about the user's own log, which only chat can read. */
const OWN_STATE = words(
  'اخدت|اخدته|اخدتها|خدت|خدته|خدتها|هاخد|اتاخد|اتاخدت|نسيت|نسيته|نسيتها|فوت|فوته|فوتها|شربت|فاضل|فاضله|فاضلي|باقي|باقيلي|ميعاد|معاد|موعد|النهارده|بكره|دلوقتي',
);
const TOPIC_FIRST = /^(?:علاج|اعراض|اسباب|سبب|فوائد|فوايد|اضرار|مخاطر|الاثار الجانبيه|اثار|الفرق بين|طرق علاج|treatment|symptoms|causes|benefits) \S/u;
const FACT = /(?:^| )(?:الفرق بين|يعني ايه|مين (?:هو|هي|اخترع|كسب)|ينفع (?:اخد|اشرب|اكل) .+ مع) \S/u;

/** Unsure means chat: Gemini can still answer there, while the other lanes cannot run app commands. */
export function classifyLane(text: string): AssistantLane {
  const clean = normalizePhrase(text);
  if (!clean || ACTION.test(clean) || PERSONAL.test(clean)) return 'chat';
  if (PLACE.test(clean) && NEAR.test(clean) && !TIME_NOUN.test(clean)) return 'maps';
  if (ASK_WEB.test(clean)) return PLACE.test(clean) ? 'maps' : 'search';
  const ownState = OWN_STATE.test(clean);
  if (WEB.test(clean) || LIVE.test(clean)) return 'search';
  if (!ownState && (TOPIC_FIRST.test(clean) || FACT.test(clean))) return 'search';
  if (NEWS.test(clean) && !WHAT.test(clean)) return 'search';
  return TOPIC.test(clean) && ASKS.test(clean) && !ownState ? 'search' : 'chat';
}
