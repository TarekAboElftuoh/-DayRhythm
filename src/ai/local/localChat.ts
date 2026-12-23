/** Fixed lines and small helpers of the Local mode conversation. The model itself never writes prose. */
import type { PersistedChatMessage } from '../../types/dayrhythm';
import { normalizePhrase } from '../egyptian/normalize';

export interface ChatPair { user: string; model: string }

export const REPHRASE = 'لو عايز تعمل حاجة في التطبيق، اكتب الأمر كامل، زي «ضيف مهمة أشتري لبن بكرة الساعة 5».';
export const ASK_DOCTOR = 'الجرعات والأدوية مش هقدر أفيدك فيها بدقة. اسأل دكتور أو صيدلي قبل ما تاخد أي حاجة.';

const MEDICINE = /(?:^| )(?:ال|لل|بال)?(?:دوا|دواء|ادويه|علاج|حبايه|برشامه|قرص|جرعه|مسكن|بنادول|باراسيتامول|بروفين|ايبوبروفين|اسبرين|مضاد|انسولين|كونكور|حديد|فيتامين)(?= |$)|(?:^| )اخد (?:ايه|كام)(?= |$)/u;
const INTAKE = /(?:^| )(?:اخد|خد|ينفع|جرعه|جرعته|كام)(?= |$)/u;
/** Intake questions get the doctor line and never reach the model. */
export const asksMedicineIntake = (text: string): boolean => {
  const clean = normalizePhrase(text);
  return MEDICINE.test(clean) && INTAKE.test(clean);
};

const HISTORY_PAIRS = 3;
/** Recent real talk. Refusals, errors, cards and Tier-0 "done" lines are left out. */
export function recentPairs(messages: readonly PersistedChatMessage[]): ChatPair[] {
  return messages.flatMap((message, i) => {
    const before = messages[i - 1];
    const real = message.role === 'model' && (message.provider === 'local' || message.provider === 'cloud')
      && !message.error && !message.pendingProposal && message.text !== REPHRASE;
    return real && before?.role === 'user' ? [{ user: before.text, model: message.text }] : [];
  }).slice(-HISTORY_PAIRS);
}
