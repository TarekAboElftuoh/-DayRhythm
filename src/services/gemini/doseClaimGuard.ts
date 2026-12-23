/** Shown in place of a "dose logged" claim. It never says "not logged before", so nobody takes a dose twice. */
export const DOSE_NOT_LOGGED_AR =
  '⚠️ الرسالة دي ما سجّلتش أي جرعة. راجع حالة الجرعة في صفحة الأدوية قبل ما تاخدها أو تسجّلها.';

const NOUN = /جرع|دوا(?!م)|ادوي|علاج|حبوب|حباي|(?<!\p{L})(?:ال)?حب[هت]|(?<!\p{L})(?:ال)?قرص|اقراص|كبسول|برشام|فيتامين|مكمل|انسولين|حقن|بخاخ|قطره|💊|💉|\b(?:doses?|med(?:s|ication|ications|icine|icines)?|pills?|tablets?|capsules?|vitamins?|supplements?|insulin)\b/u;

// Words right before the verb that make it a denial, a condition, or something the user did.
const NOT_A_CLAIM = '(?<!(?<!\\p{L})(?:لم|لن|لو|اذا|لما|ما|مش|هل|انت|انتي|حضرتك|اللي|التي|الذي|يكون|كنت)\\s+)';
const START = `${NOT_A_CLAIM}(?<!\\p{L})[وف]?`;
const TO_YOU = '(?:ل(?:ك|كم|حضرتك))?';

/** "I logged it": only a tool call could make this true. */
const ACTIVE = new RegExp(
  `${START}(?:(?:سجلت|احتسبت|دونت|اثبت)(?:ها|هو|ه|هم)?${TO_YOU}(?!\\p{L})|علمت(?:ها|ه)?${TO_YOU}\\s(?=.{0,40}(?:علي|ماخوذ|اتاخد))|حطيت(?:${TO_YOU}|\\s+لك)\\s+علامه)`
  + "|\\bi(?:['’]ve| have)?(?: just| already)? (?:logged|recorded|marked|tracked)\\b",
  'u',
);
/** "It was logged": may be a true report when the model has just read the day. */
const PASSIVE = new RegExp(
  `${START}(?:تم(?:ت)?\\s+(?:التسجيل|تسجيل|احتساب|تدوين|تاكيد|اثبات)|اتسجل(?:ت|و)?${TO_YOU}(?!\\p{L})|تسجلت(?!\\p{L})|اتعلم(?:ت)?\\s+علي|اتحط(?:ت)?\\s+علامه)`
  + '|(?<!already )\\b(?:logged|recorded|marked as taken)\\b',
  'u',
);
/** English passive that is a denial, an offer or a truthful "no dose logged yet". */
const ENGLISH_NOT_DONE = /\b(?:no|not|never|be|once|if|when|can|will|should)\b|n['’]t\b/;

// Claims that name nothing, so the user's message decides. «تم تسجيل 5 أكواب» names something else.
const BARE = /(?<!\p{L})(?:تمت?\s+(?:التسجيل|(?:تسجيل|تاكيد|احتساب|تدوين)(?:ها|ه))|اتسجل[تو]?|اتحطت?\s+علامه)(?!\p{L})(?!\s+(?:\p{N}|في(?!\p{L})))/u;
const ONLY_DONE = /^[^\p{L}\p{N}]*(?:تم|done)[^\p{L}\p{N}]*$/u;
const LOGGED_A_REMINDER = /(?:سجل\S*|تسجيل)\s+(?:لك\s+)?(?:ال)?(?:تنبيه|تذكير|موعد|ميعاد|حدث)/u;

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');
}

/** True when a reply says a dose was logged. The caller has already checked that no medication action came with it. */
export function claimsDoseLogged(
  reply: string,
  context: { userMessage: string; medicationNames: string[]; usedReadTools: boolean; hasOtherProposal: boolean },
): boolean {
  const names = context.medicationNames.map((name) => normalize(name).trim()).filter((name) => name.length > 1);
  const mentionsDose = (text: string) => NOUN.test(text) || names.some((name) => text.includes(name));
  const askedAboutDose = mentionsDose(normalize(context.userMessage));

  if (askedAboutDose && !context.hasOtherProposal && ONLY_DONE.test(normalize(reply))) return true;
  return (normalize(reply).match(/[^.!\n؟?]+[.!؟?]*/g) ?? []).some((sentence) => {
    if (/[؟?]\s*$/.test(sentence)) return false;
    // «سجلت تنبيه الدواء» beside a real calendar card is about the reminder.
    if (context.hasOtherProposal && LOGGED_A_REMINDER.test(sentence)) return false;
    const about = mentionsDose(sentence);
    if (ACTIVE.test(sentence)) return about || askedAboutDose;
    return !context.usedReadTools && PASSIVE.test(sentence) && !ENGLISH_NOT_DONE.test(sentence)
      && (about || (askedAboutDose && BARE.test(sentence)));
  });
}
