/**
 * Command verbs in normalized Egyptian Arabic. Without vowels many of them are also plain words: «شغل» is
 * "work", «غير» is "non-", «سجل» is "log". Those count only where a command starts, or with a verb prefix.
 */
const SUFFIX = '(?:لي|ني|ه|ها|هم|هولي|هالي)?';
const LEAD = '^(?:(?:و|لا|طب|طيب|يلا|ممكن|عايز|عايزك|عاوز|عاوزك|محتاج|محتاجك|تقدر|ينفع|لو سمحت|من فضلك|بقولك|يسطا|ياسطا) )*';
const HOMOGRAPHS = 'سجل|عدل|غير|نقل|حجز|فكر|شغل|وقف|علم|قدم|مسح|حدث|اجل';

function verbs(plain: string, homographs = HOMOGRAPHS): RegExp {
  return new RegExp([
    `(?:^| )(?:و|ف)?(?:ا|ت)?(?:${plain})${SUFFIX}(?= |$)`,
    `(?:^| )(?:و|ف)?ت(?:${homographs})${SUFFIX}(?= |$)`,
    `${LEAD}(?:${homographs})${SUFFIX}(?= |$)`,
  ].join('|'), 'u');
}

/** "ممكن تضيف…", "عايزك تسجل…": a request, even when it opens like a question or names a medicine. */
export const COMMAND = verbs('ضيف|ضف|اضف|احذف|حذف|امسح|شيل|الغي|لغي|انقل|حط|احجز|اقفل|ابدا');

/** Verbs that change a setting; "وزني 80" and "صايم بكرة" do it without one. */
export const CHANGE = new RegExp(`${verbs('خلي|ظبط|اظبط|اضبط|فعل|اوقف|اقفل|قفل|زود|قلل|حط|الغي|لغي|رجع|انهي|كتم|ضيف|شيل|اعمل', `${HOMOGRAPHS}|سكت`).source}|(?:^| )(?:وزني|طولي|وضع|بقي|بقيت|هصوم|صايم|مسافر|اعدادات|اعداد)(?= |$)`, 'u');

/** Everyday verbs that ask for an action rather than for information. */
export const DO_IT = /(?:^| )(?:و|ف)?(?:ا|ت)?(?:رتب|نظم|لخص|زود|خلي|اعمل|عمل|اكتب)(?:لي|ني|ه|ها|هم)?(?= |$)/u;
