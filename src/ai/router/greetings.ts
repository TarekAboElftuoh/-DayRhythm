import { normalizePhrase } from '../egyptian/normalize';

const CHECK_IN = 'ازيك|ازيكو|عامل ايه|عامله ايه|ايه الاخبار|اخبارك ايه|ايه اخبارك|اخبارك|الدنيا عامله ايه|ezayak';
const OTHER = 'هاي|هالو|هلا|اهلا|اهلين|سلام|السلام عليكم|يا|يسطا|ياسطا|اسطا|صاحبي|معلم|باشا|تمام|صباح الخير|صباح النور|مساء الخير|مساء النور|شكرا|تسلم|ميرسي|hi|hey|hello|thanks';
const GREETING = `(?:و ?(?:انت )?)?(?:${CHECK_IN}|${OTHER})`;
// Every word must belong to a greeting. A news topic or command makes the whole match fail.
const CASUAL = new RegExp(`^${GREETING}(?: ${GREETING})*$`, 'u');
export const isCasualChat = (text: string): boolean => CASUAL.test(normalizePhrase(text));

const REPLIES: ReadonlyArray<[RegExp, readonly string[]]> = [
  [/السلام عليكم/u, ['وعليكم السلام ورحمة الله! أساعدك في إيه النهارده؟']],
  [/صباح/u, ['صباح النور! تحب نشوف يومك فيه إيه؟', 'صباح الفل! أساعدك في إيه النهارده؟']],
  [/مساء/u, ['مساء النور! محتاج مني حاجة؟', 'مساء الفل! تحب نرتب بكرة؟']],
  [/شكرا|تسلم|ميرسي|thanks/u, ['العفو! أنا موجود لو احتجت حاجة تانية.', 'الله يسلمك! لو في حاجة تانية قولّي.']],
  [new RegExp(CHECK_IN, 'u'), [
    'الحمد لله تمام، وأنت عامل إيه؟ محتاج أرتّبلك إيه النهارده؟',
    'بخير الحمد لله، إنت أخبارك إيه النهارده؟',
  ]],
  [/تمام/u, ['تمام، أنا معاك لو احتجت حاجة.', 'كله تمام! قولّي لو محتاج حاجة.']],
];
const HELLO = ['أهلاً بيك! أساعدك في إيه؟', 'أهلاً وسهلاً! قولّي محتاج إيه النهارده.'];

export function greetBack(text: string, nowMs: number): string | undefined {
  const clean = normalizePhrase(text);
  if (!CASUAL.test(clean)) return undefined;
  const replies = REPLIES.find(([pattern]) => pattern.test(clean))?.[1] ?? HELLO;
  return replies[Math.floor(nowMs / 1000) % replies.length];
}
