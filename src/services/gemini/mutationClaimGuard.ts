import { normalize, notAClaim, splitSentences } from './claimText';

/** It speaks about this reply only: a card the user confirmed earlier may really have changed something. */
export const NOTHING_CHANGED_AR =
  '⚠️ الرد ده ما نفّذش أي حذف أو نقل أو تعديل. لو لسه محتاج التغيير، ابعت الطلب تاني.';

const ITEM = '(?:ال)?(?:حدث|احداث|موعد|مواعيد|ميعاد|معاد|اجتماع|اجتماعات|مهمه|مهمت|مهام|تاسك|عاده|عادت|عادات|تنبيه|تنبيهات|تذكير|منبه|نشاط|دوا|دواء|ادويه|علاج|فيتامين|مكمل|جرعه|جرعت)(?:ك|ي|ها|ه|ين)?(?!\\p{L})';
const ITEM_EN = '(?:events?|meetings?|appointments?|tasks?|habits?|reminders?|alarms?|medications?)\\b';
/** The item has to be the object: «عدلت رسالة الاجتماع» is about a text. */
const DIRECT_ITEM = new RegExp(`^\\s+(?:(?:لك|لكم|كل|جميع)\\s+)*${ITEM}|^\\s+(?:(?:the|your|that|this|all)\\s+)*(?:\\w+\\s+)?${ITEM_EN}`, 'u');
const ITEM_FIRST = new RegExp(`(?<!\\p{L})[وف]?${ITEM}`, 'u');

const START = `${notAClaim('|تكون|انك|بانك|لانك')}(?<!\\p{L})[وف]?`;
const PRONOUN = '(?<pronoun>ها|هم|ه)?';
/** «حذفت»: only a tool call could make this true, even after reading the day. */
const ACTIVE = new RegExp(
  `${START}(?:حذفت|مسحت|شلت|لغيت|الغيت|نقلت|اجلت|رحلت|عدلت|غيرت)${PRONOUN}(?:ل(?:ك|كم|حضرتك))?(?!\\p{L})`,
  'u',
);
const ACTIVE_EN = /\bi(?:['’]ve| have)?(?: just| already)? (?:deleted|removed|cancell?ed|moved|rescheduled|postponed|updated|edited|changed)\b(?<pronoun> it| them)?/u;
/** «تم الحذف»: may be a true report of something done earlier, so it counts only when this message ordered it. */
const PASSIVE = new RegExp(
  `${START}(?:تمت?\\s+(?:ال)?(?:حذف|مسح|الغاء|نقل|تاجيل|ترحيل|تعديل|تغيير)${PRONOUN}|ات(?:حذف|مسح|شال|لغي|لغ|نقل|اجل|عدل|غير)(?:ت|و)?)(?!\\p{L})`,
  'u',
);
/** «المهمة اللي حذفتها امبارح» describes something older. */
const EARLIER = /(?<!\p{L})(?:اللي|التي|الذي|امبارح|سابقا|قبل كده|من شويه|من قبل)(?!\p{L})/u;

/** «العيادة أجلت الموعد» is written like «أجلت الموعد». Without an order, the verb has to open its clause. */
const OPENS_CLAUSE = /(?:^|[^\p{L}\p{N}\s])\s*(?:(?:انا|لقد|قد|خلاص|تمام|حاضر|طيب|ايوه|كمان|فعلا|بالفعل)\s+)*$/u;

// «غير» also means "other than", and «من أجل» "for the sake of".
const ORDER = /(?<!\p{L})[وف]?(?:احذف|امسح|شيل|الغي|لغي|انقل|(?<!من\s+)اجل|رحل|عدل|(?<=(?:^|[^\p{L}\p{N}\s]|(?<!\p{L})(?:عايز|عايزه|عاوز|عاوزه|ممكن|سمحت|فضلك))\s*[وف]?)غير)(?:ي|و)?(?:ها|ه|هم|لي|هالي|هولي)?(?!\p{L})|\b(?:delete|remove|cancel|move|reschedule|postpone|edit|change)\b/u;
const NOTHING_FOLLOWS = /^[^\p{L}\p{N}]*(?:(?:بنجاح|خلاص|فعلا|لك)[^\p{L}\p{N}]*)*$/u;
/** Rewriting a text also answers «عدلتها», but then the new text makes the reply longer. */
const SHORT_REPLY = 120;

/** True when a reply says it deleted, moved or edited an item. The caller has checked that no proposal came with it. */
export function claimsMutationDone(reply: string, userMessage: string): boolean {
  const text = normalize(reply);
  const message = normalize(userMessage);
  const ordered = ORDER.test(message) && !/[؟?]\s*$/.test(message);
  const short = text.trim().length <= SHORT_REPLY;
  const messageWords = new Set(message.match(/[\p{L}\p{N}]+/gu) ?? []);

  return splitSentences(text).some((sentence) => {
    if (/[؟?]\s*$/.test(sentence) || EARLIER.test(sentence)) return false;
    const active = ACTIVE.exec(sentence) ?? ACTIVE_EN.exec(sentence);
    const claim = active ?? PASSIVE.exec(sentence);
    if (!claim) return false;
    const rest = sentence.slice(claim.index + claim[0].length);
    if (DIRECT_ITEM.test(rest)) {
      return ordered || Boolean(active && (/^[a-z]/.test(claim[0]) || OPENS_CLAUSE.test(sentence.slice(0, claim.index))));
    }
    // No item named after the verb: this message has to be the order it answers.
    if (!ordered || !short || /:(?!\d)/.test(rest)) return false;
    const object = /^\s+([\p{L}\p{N}]+)/u.exec(rest)?.[1] ?? '';
    return Boolean(claim.groups?.pronoun) || NOTHING_FOLLOWS.test(rest) || messageWords.has(object)
      || ITEM_FIRST.test(sentence.slice(0, claim.index));
  });
}
