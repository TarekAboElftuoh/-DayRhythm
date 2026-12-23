/** Splits "do X and also Y" into two commands. Precision first: anything doubtful stays one message. */
import { normalizeEgyptian } from '../egyptian/normalize';
import { withoutWhen } from '../local/localWhen';
import type { LocalReply } from './localReply';
import { NEGATION } from './slotBuilders';

const LEAD = '(?:(?:ممكن|طب|طيب|يلا|لو سمحت|من فضلك|عايزك|عاوزك|عايز|عاوز) )*';
const ITEM = '(?:ال)?(?:مهمه|ميعاد|معاد|موعد|عاده|دوا|دواء|تذكير|منبه|نشاط|هوايه)';
const CUP = '(?:\\d+ )?(?:ال)?(?:كوب|كوبايه|كوبايات|كوبايتين|ميه)';
/** A verb and the thing it acts on. A bare verb is not enough: "وألغي الاشتراك" may be part of a title. */
const HEAD = new RegExp(`^${LEAD}(?:${[
  `(?:ت|ا)?(?:ضيف|ضف|اضف|اعمل|اكتب|سجل)(?:لي)? (?:${ITEM}|${CUP})`,
  `(?:ت|ا)?(?:احذف|حذف|امسح|شيل|الغي|لغي|عدل|غير|انقل|اجل)(?:لي)? ${ITEM}`,
  `(?:ت|ا)?(?:احجز|حجز)(?:لي)? ${ITEM}`,
  '(?:ت)?(?:صحيني|فكرني)',
  '(?:ت|ا)?(?:ابدا|شغل)(?:لي)? (?:جلسه )?(?:ال)?(?:تركيز|تايمر)',
  '(?:ت|ا)?(?:اقفل|شغل|فعل|وقف)(?:لي)? (?:ال)?درع',
  '(?:ت|ا)?(?:ظبط|اظبط|اضبط|حط)(?:لي)? (?:ال)?منبه',
  `(?:شربت|اخدت) (?:${CUP}|(?:ال)?(?:دوا|دواء|حبايه|برشامه))`,
].join('|')})(?= |$)`, 'u');

const JOINER = /^(?:و|وكمان|وبعدين|وبعدها|ثم)$/u;
const FILLER = /^(?:و?كمان|و?بعدين|و?بعدها|كده)$/u;
/** Conditions, choices, questions and quoted titles are never cut apart. */
const UNSAFE = /[?؟«»"“”]|(?:^| )(?:لو|لكن|ولا|بس|هل|ليه|ازاي)(?= |$)/u;

/** "وفكرني بيها", "وفكرني بكرة": a detail of the first command, not a second one. */
const REFERS_BACK = /(?:^| )(?:بيها|بيه|بيهم|قبلها|قبله|بعدها|عليها|ساعتها|وقتها)(?= |$)/u;
const REMIND = new RegExp(`^${LEAD}(?:ت)?فكرني(?= |$)`, 'u');

/** 0 or 1: how many letters («و») stand before the command that opens this phrase. */
const headIn = (phrase: string) => HEAD.test(phrase) ? 0 : phrase.startsWith('و') && HEAD.test(phrase.slice(1)) ? 1 : undefined;

function read(text: string) {
  const raw = text.trim().split(/\s+/);
  const words = raw.map((word) => normalizeEgyptian(word).replace(/[،,.!؛؟?]+/gu, ''));
  const cuts: Array<{ end: number; from: number; strip: number }> = [];
  for (let i = 1; i < words.length; i++) {
    let from = i;
    if (JOINER.test(words[i]) || (words[i] === 'وبعد' && words[i + 1] === 'كده')) {
      from = i + 1;
      while (from < words.length && FILLER.test(words[from])) from++;
    } else if (!words[i].startsWith('و')) continue;
    const strip = headIn(words.slice(from).join(' '));
    // Without a joining word the verb itself must carry the «و».
    if (strip === undefined || (from === i && !strip)) continue;
    const next = words.slice(from).join(' ').slice(strip);
    const said = [raw[from].slice(strip), ...raw.slice(from + 1)].join(' ');
    if (REFERS_BACK.test(next) || (REMIND.test(next) && !withoutWhen(said).includes(' '))) continue;
    cuts.push({ end: i, from, strip });
    i = from;
  }
  return { raw, words, cuts };
}

/** A second command anywhere, even in a message too doubtful to split, so it is never dropped without a word. */
export const hasSecondCommand = (text: string): boolean => read(text).cuts.length > 0;
export const commandCount = (text: string): number => read(text).cuts.length + 1;

export function splitClauses(text: string): [string, string] | undefined {
  const { raw, words, cuts } = read(text);
  const whole = words.join(' ');
  if (cuts.length !== 1 || UNSAFE.test(text) || UNSAFE.test(whole) || NEGATION.test(whole)) return undefined;
  const [{ end, from, strip }] = cuts;
  const lead = headIn(words.slice(0, end).join(' '));
  if (lead === undefined) return undefined;
  const clean = (part: string[]) => part.join(' ').replace(/[\s،,.!؛]+$/u, '');
  const first = clean([raw[0].slice(lead), ...raw.slice(1, end)]);
  const second = clean([raw[from].slice(strip), ...raw.slice(from + 1)]);
  const complete = (part: string) => part.split(' ').length > 1;
  return complete(first) && complete(second) ? [first, second] : undefined;
}

/** Tier-0 for the whole message, else for both halves; one half alone is left for the model. */
export function tierZeroTurn(text: string, run: (part: string) => LocalReply | undefined): LocalReply | undefined {
  const whole = run(text);
  const parts = whole ? undefined : splitClauses(text);
  if (!parts) return whole;
  const [first, second] = parts.map(run);
  return first?.pendingProposal && second?.pendingProposal ? { ...first, more: [second] } : undefined;
}
