/** Free conversation with the on-device model: no tools, plain Egyptian Arabic. */
import type { PersistedChatMessage } from '../../types/dayrhythm';
import { normalizePhrase } from '../egyptian/normalize';
import { APP_SUMMARY } from '../router/appHelp';
import type { AiLlmMessage } from '../native/aiBridgeTypes';
import { CHAT_SAMPLING, completeWithLocalLlm, type Complete } from './llmClient';
import { LocalLlmError } from './localErrors';
import { LOCAL_MODEL } from './localProvider';
import type { JsonSchema } from './toolJsonSchema';

export interface ChatPair { user: string; model: string }

export const REPHRASE = 'لو عايز تعمل حاجة في التطبيق، اكتب الأمر كامل، زي «ضيف مهمة أشتري لبن بكرة الساعة 5».';
export const ASK_DOCTOR = 'الجرعات والأدوية مش هقدر أفيدك فيها بدقة. اسأل دكتور أو صيدلي قبل ما تاخد أي حاجة.';

/** The model once answered a greeting with "I don't want to be a friend"; such a line is never shown or remembered. */
const COLD = /(?:^| )(?:مش (?:عايز|عاوز|هقدر|ممكن) (?:اكون|ابقي) (?:صديق|صاحب)\S*|(?:مش|لست) (?:صديق|صاحب)(?:ك|ي)?)(?= |$)/u;
const WARM = 'أهلاً بيك! أنا معاك، قولّي أساعدك في إيه النهارده؟';

/** Free chat runs nothing, so "I added it" or "I will remind you" is always false. */
const CLAIM = /(?:^| )(?<!(?:مش|لو|انت|انتي) )(?:و|ف)?(?:(?:ضفت|اضفت|سجلت|لغيت|حذفت|مسحت|عدلت|نقلت|اجلت|ظبطت|حطيت|جدولت|فكرت|نبهت|شغلت)(?:ها|ه|هم|ك|لك|لكي|لكم|هولك|هالك)?|ه(?:ا)?(?:ضيف|سجل|لغي|حذف|مسح|عدل|نقل|اجل|ظبط|حط|جدول|فكر|نبه|صحي|تذكر|شغل)(?:ها|ه|هم|ك|كي|لك|لكي|هولك|هالك)?|تم(?:ت)? (?:ال)?(?:اضافه|تسجيل|حذف|الغاء|تعديل|حفظ|جدوله|ضبط)\S*)(?= |$)/u;
const DOSE = /(?:^| )(?:\d+|نص|حبه|حبايه|قرص|حبتين|قرصين|حبايتين|جرعتين|كبسولتين)(?: (?:او|ل|الي|\d+))* ?(?:حبه|حبايه|حبات|حبايات|قرص|اقراص|برشامه|كبسوله|كبسولات|جرعه|جرعات|ملجم|مجم|مليجرام|ملي|جرام|mg|واحده|كل|في اليوم|يوميا)(?= |$)/u;
const MEDICINE = /(?:^| )(?:ال|لل|بال)?(?:دوا|دواء|ادويه|علاج|حبايه|برشامه|قرص|جرعه|مسكن|بنادول|باراسيتامول|بروفين|ايبوبروفين|اسبرين|مضاد|انسولين|كونكور|حديد|فيتامين)(?= |$)|(?:^| )اخد (?:ايه|كام)(?= |$)/u;
const INTAKE = /(?:^| )(?:اخد|خد|ينفع|جرعه|جرعته|كام)(?= |$)/u;
/** Tested on the real model: it gives wrong intake advice (iron with milk), so it is never asked. */
export const asksMedicineIntake = (text: string): boolean => {
  const clean = normalizePhrase(text);
  return MEDICINE.test(clean) && INTAKE.test(clean);
};

const MAX_TOKENS = 220;
const HISTORY_PAIRS = 3;
const clip = (text: string, length: number) => text.replace(/\s+/g, ' ').trim().slice(0, length);

/** Android only accepts a JSON object, so its reply travels in this envelope. Windows sends no schema at all. */
export const REPLY_ENVELOPE: JsonSchema = {
  type: 'object',
  properties: { reply: { type: 'string', maxLength: 600 } },
  required: ['reply'],
  additionalProperties: false,
};

/** The whole message is a greeting or thanks: no tool could match, so the routing round is skipped. */
const CASUAL = /^(?:(?:هاي|هالو|هلا|اهلا|اهلين|سلام|السلام عليكم|يا|يسطا|ياسطا|اسطا|صاحبي|معلم|باشا|ازيك|ازيكو|عامل ايه|عامله ايه|اخبارك|اخبارك ايه|صباح الخير|صباح النور|مساء الخير|مساء النور|شكرا|تسلم|ميرسي|hi|hey|hello|thanks|ezayak) ?)+$/u;
export const isCasualChat = (text: string): boolean => CASUAL.test(normalizePhrase(text));

/** Greetings are answered here: instant, always warm, and a small model cannot turn them into something odd. */
const GREETINGS: ReadonlyArray<[RegExp, readonly string[]]> = [
  [/السلام عليكم/u, ['وعليكم السلام ورحمة الله! أساعدك في إيه النهارده؟']],
  [/صباح/u, ['صباح النور! تحب نشوف يومك فيه إيه؟', 'صباح الفل! أساعدك في إيه النهارده؟']],
  [/مساء/u, ['مساء النور! محتاج مني حاجة؟', 'مساء الفل! تحب نرتب بكرة؟']],
  [/شكرا|تسلم|ميرسي|thanks/u, ['العفو! أنا موجود لو احتجت حاجة تانية.', 'الله يسلمك! لو في حاجة تانية قولّي.']],
  [/ازيك|عامل|اخبارك|ezayak/u, ['الحمد لله تمام! إنت عامل إيه؟', 'بخير الحمد لله، إنت أخبارك إيه النهارده؟']],
];
const HELLO = ['أهلاً بيك! أساعدك في إيه؟', 'أهلاً وسهلاً! قولّي محتاج إيه النهارده.'];

export function greetBack(text: string, nowMs: number): string | undefined {
  if (!isCasualChat(text)) return undefined;
  const replies = GREETINGS.find(([pattern]) => pattern.test(normalizePhrase(text)))?.[1] ?? HELLO;
  return replies[Math.floor(nowMs / 1000) % replies.length];
}

export const EXAMPLES: readonly ChatPair[] = [
  { user: 'أعمل إيه الأول النهارده؟', model: 'ابدأ بأقرب حاجة ليها ميعاد، وبعدها أكتر حاجة محتاجة تركيز، وسيب الخفيف للآخر.' },
  { user: 'مين انت', model: 'أنا مساعد DayRhythm. بساعدك ترتب مهامك ومواعيدك وعاداتك، وأي تغيير بعرضه عليك الأول.' },
  { user: 'انت كويس؟', model: 'آه الحمد لله تمام، تسلم على سؤالك! إنت أخبارك إيه؟' },
  { user: 'ازاي اركز في المذاكرة؟', model: 'اقفل الموبايل، وذاكر 25 دقيقة وريّح 5. ابدأ بأصعب حاجة وانت لسه فايق.' },
  { user: 'انت مش بترد ليه', model: 'حقك عليا، أنا معاك أهو. قولّي عايز إيه وهرد عليك.' },
  { user: 'زهقان اوي', model: 'معلش، بتحصل لينا كلنا. قوم اتمشى شوية أو كلّم حد بتحبه. إيه اللي مزهقك؟' },
  { user: 'يومي كان طويل', model: 'يا ساتر، حمد الله على السلامة. ريّح شوية وبعدين نشوف اللي فاضل.' },
  { user: 'مش عارف ابدأ منين', model: 'ولا يهمك، خد أصغر حاجة وخلّصها، والباقي هييجي.' },
  { user: 'ماشي تمام', model: 'تمام، أنا معاك لو عوزت حاجة.' },
];

const SYSTEM = [
  'أنت مساعد DayRhythm، تطبيق تنظيم اليوم. شغال على جهاز المستخدم من غير إنترنت.',
  'بتتكلم مصري طبيعي بأدب وود وبساطة. جملة أو اتنين بالكتير، من غير قوايم ولا علامات تنسيق.',
  'استخدم كلام أهل القاهرة بس: «بتاعك» و«عايز» و«دلوقتي» و«كده».',
  `تقدر تساعد في: ${APP_SUMMARY}.`,
  'أي تغيير في التطبيق بيظهر للمستخدم في بطاقة يوافق عليها أو يرفضها. في الكلام العادي ما تقولش إنك نفذت أو ضفت أو سجلت حاجة.',
  'لو المستخدم عايز تغيير، اطلب منه يكتبه في رسالة واحدة بتفاصيله.',
  'لو السؤال عن يومه أو مهامه أو مواعيده، جاوب من «حالة التطبيق» بس، ولو المعلومة مش فيها قول إنها مش ظاهرة عندك.',
  'ما تخترعش أسعار أو أخبار أو طقس أو مواعيد. لو مش متأكد، قول إنك مش متأكد.',
  'ما تحددش جرعات أدوية ولا تشخّص. في الحاجات الطبية قول يسأل دكتور أو صيدلي.',
].join('\n');

/** Recent real talk. Refusals, errors, cards and Tier-0 "done" lines are left out, or the model would copy them. */
export function recentPairs(messages: readonly PersistedChatMessage[]): ChatPair[] {
  return messages.flatMap((message, i) => {
    const before = messages[i - 1];
    const real = message.role === 'model' && (message.provider === 'local' || message.provider === 'cloud')
      && !message.error && !message.pendingProposal && message.text !== REPHRASE && !COLD.test(normalizePhrase(message.text));
    return real && before?.role === 'user' ? [{ user: before.text, model: message.text }] : [];
  }).slice(-HISTORY_PAIRS);
}

export interface ChatRequest {
  text: string;
  history: readonly ChatPair[];
  nowMs: number;
  timeZone: string;
  /** Live app state from `buildSnapshot`. */
  snapshot?: string;
}

export function buildChatMessages({ text, history, nowMs, timeZone, snapshot }: ChatRequest): AiLlmMessage[] {
  const today = new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
    timeZone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit',
  }).format(nowMs);
  return [
    { role: 'system', content: `${SYSTEM}\n${snapshot ? `حالة التطبيق:\n${snapshot}` : `دلوقتي: ${today}.`}` },
    ...[...EXAMPLES, ...history].flatMap(({ user, model }): AiLlmMessage[] => [
      { role: 'user', content: clip(user, 200) },
      { role: 'assistant', content: clip(model, 300) },
    ]),
    { role: 'user', content: text.slice(0, 600) },
  ];
}

/** Plain text, or the envelope. A cut-off envelope still yields the text it got to. */
export function parseChatReply(raw: string | undefined, envelope: boolean): string {
  const text = (raw ?? '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  if (!envelope) return text.replace(/\*\*|^#+ /gmu, '').trim();
  const body = /^\{\s*"reply"\s*:\s*"((?:[^"\\]|\\.)*)/u.exec(text)?.[1] ?? '';
  try {
    return (JSON.parse(`"${body}"`) as string).trim();
  } catch {
    return '';
  }
}

/** Stops a loop the native repeat penalty let through: a sentence said twice, or one phrase running on. */
export function withoutRepeats(reply: string): string {
  const seen = new Set<string>();
  const kept = (reply.match(/[^.!؟?\n]+[.!؟?\n]*/gu) ?? [reply]).filter((sentence) => {
    const key = normalizePhrase(sentence);
    if (!key) return true;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).join('').trim();
  return kept.replace(/(\S+(?:\s+\S+){0,5}?)(?:[\s،,]+\1){2,}/gu, '$1').trim();
}

/** The prompt asks for this too, but a small model does not always listen. */
export function guardChatReply(question: string, reply: string): string {
  const clean = normalizePhrase(reply);
  if (CLAIM.test(clean)) return REPHRASE;
  if (COLD.test(clean)) return WARM;
  return DOSE.test(clean) && MEDICINE.test(normalizePhrase(`${question} ${reply}`)) ? ASK_DOCTOR : reply;
}

export async function chatLocally(
  request: ChatRequest & { envelope: boolean },
  signal: AbortSignal,
  complete: Complete = completeWithLocalLlm,
): Promise<string> {
  if (asksMedicineIntake(request.text)) return ASK_DOCTOR;
  const raw = await complete({
    messages: buildChatMessages(request),
    jsonSchema: request.envelope ? REPLY_ENVELOPE : {},
    maxTokens: MAX_TOKENS,
    packId: LOCAL_MODEL,
    ...CHAT_SAMPLING,
  }, signal, { keepCutOff: true });
  signal.throwIfAborted();
  const reply = withoutRepeats(parseChatReply(raw, request.envelope));
  if (!reply) throw new LocalLlmError('empty');
  return guardChatReply(request.text, reply);
}
