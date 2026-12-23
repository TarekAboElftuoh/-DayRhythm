/** Free conversation with the on-device model: no tools, plain Egyptian Arabic. */
import type { PersistedChatMessage } from '../../types/dayrhythm';
import { normalizePhrase } from '../egyptian/normalize';
import type { AiLlmMessage } from '../native/aiBridgeTypes';
import { completeWithLocalLlm, type Complete } from './llmClient';
import { LocalLlmError } from './localErrors';
import { LOCAL_MODEL } from './localProvider';
import type { JsonSchema } from './toolJsonSchema';

export interface ChatPair { user: string; model: string }

export const REPHRASE = 'لو عايز تعمل حاجة في التطبيق، اكتب الأمر كامل، زي «ضيف مهمة أشتري لبن بكرة الساعة 5».';
export const ASK_DOCTOR = 'الجرعات والأدوية مش هقدر أفيدك فيها بدقة. اسأل دكتور أو صيدلي قبل ما تاخد أي حاجة.';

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

const EXAMPLES: readonly ChatPair[] = [
  { user: 'هاي', model: 'أهلاً بيك! عامل إيه النهارده؟' },
  { user: 'ازاي اركز في المذاكرة؟', model: 'اقفل الموبايل، وذاكر 25 دقيقة وريّح 5. ابدأ بأصعب حاجة وانت لسه فايق.' },
  { user: 'يسطا', model: 'أيوه يسطا، معاك. محتاج إيه؟' },
  { user: 'انت مش بترد ليه', model: 'حقك عليا، أنا معاك أهو. قولّي عايز إيه وهرد عليك.' },
  { user: 'يعني ايه بروتين؟', model: 'البروتين مادة في الأكل بتبني العضلات، وبتلاقيه في البيض والفراخ والفول.' },
  { user: 'زهقان اوي', model: 'معلش، بتحصل لينا كلنا. قوم اتمشى شوية أو كلّم حد بتحبه. إيه اللي مزهقك؟' },
];

const SYSTEM = [
  'أنت المساعد المحلي في تطبيق DayRhythm لتنظيم اليوم، وشغال على جهاز المستخدم من غير إنترنت.',
  'رد باللهجة المصرية العامية بس، بكلام بسيط ومفهوم زي ما المصريين بيتكلموا، في جملة لتلات جمل.',
  'رد على اللي المستخدم قاله بالظبط. لو مش فاهم، اسأله سؤال واحد قصير.',
  'ما تقولش إنك نفذت أو سجلت أو ضفت حاجة. لو طلب كده، اطلب منه يكتب الأمر كامل في رسالة واحدة.',
  'ما تخترعش أسعار أو أخبار أو طقس أو مواعيد. لو مش متأكد من معلومة، قول إنك مش متأكد.',
  'ما تحددش جرعات أدوية ولا تشخّص. في الحاجات الطبية قول يسأل دكتور أو صيدلي.',
].join('\n');

/** Recent real talk. Refusals, errors, cards and Tier-0 "done" lines are left out, or the model would copy them. */
export function recentPairs(messages: readonly PersistedChatMessage[]): ChatPair[] {
  return messages.flatMap((message, i) => {
    const before = messages[i - 1];
    const real = message.role === 'model' && (message.provider === 'local' || message.provider === 'cloud')
      && !message.error && !message.pendingProposal && message.text !== REPHRASE;
    return real && before?.role === 'user' ? [{ user: before.text, model: message.text }] : [];
  }).slice(-HISTORY_PAIRS);
}

export function buildChatMessages(text: string, history: readonly ChatPair[], now: { nowMs: number; timeZone: string }): AiLlmMessage[] {
  const today = new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
    timeZone: now.timeZone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit',
  }).format(now.nowMs);
  return [
    { role: 'system', content: `${SYSTEM}\nدلوقتي: ${today}.` },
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
  if (!envelope) return text;
  const body = /^\{\s*"reply"\s*:\s*"((?:[^"\\]|\\.)*)/u.exec(text)?.[1] ?? '';
  try {
    return (JSON.parse(`"${body}"`) as string).trim();
  } catch {
    return '';
  }
}

/** The prompt asks for this too, but a small model does not always listen. */
export function guardChatReply(question: string, reply: string): string {
  const clean = normalizePhrase(reply);
  if (CLAIM.test(clean)) return REPHRASE;
  return DOSE.test(clean) && MEDICINE.test(normalizePhrase(`${question} ${reply}`)) ? ASK_DOCTOR : reply;
}

export async function chatLocally(
  request: { text: string; history: readonly ChatPair[]; nowMs: number; timeZone: string; envelope: boolean },
  signal: AbortSignal,
  complete: Complete = completeWithLocalLlm,
): Promise<string> {
  if (asksMedicineIntake(request.text)) return ASK_DOCTOR;
  const raw = await complete({
    messages: buildChatMessages(request.text, request.history, request),
    jsonSchema: request.envelope ? REPLY_ENVELOPE : {},
    maxTokens: MAX_TOKENS,
    packId: LOCAL_MODEL,
  }, signal, { keepCutOff: true });
  signal.throwIfAborted();
  const reply = parseChatReply(raw, request.envelope);
  if (!reply) throw new LocalLlmError('empty');
  return guardChatReply(request.text, reply);
}
