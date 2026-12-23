/** Joins a short answer to the question it belongs to, since each local command must stand on its own. */
import type { PersistedChatMessage } from '../../types/dayrhythm';
import { DATE } from '../egyptian/dates';
import { normalizeEgyptian, normalizePhrase } from '../egyptian/normalize';
import { CLOCK } from '../egyptian/times';
import { COMMAND } from './localVerbs';
import { joinAnswer } from './localWhen';

/** Every question the assistant asks to complete a command, here and in Tier-0. */
const QUESTION = /^(?:قصدك |تقصد |محتاج اعرف |الساعه .+ ولا بالليل|ساعه .+ ولا بالليل|\S+ .*الصبح ولا بالليل|ممكن تحدد اليوم والساعه|ما ينفعش احط ده )/u;
const NEW_REQUEST = /(?:^| )(?:وريني|اعرض|رجع|شربت|اخدت|خلصت|صحيني|كمل|خلي)(?= |$)/u;
const CORRECTION = /^(?:لا|لاء|قصدي|خليها|خليه|غيرها)(?= )/u;

/** The full command when this message only completes or corrects the previous one; otherwise nothing. */
export function completeRequest(messages: readonly PersistedChatMessage[], answer: string): string | undefined {
  const last = messages.at(-1);
  const before = messages.at(-2);
  if (last?.role !== 'model' || last.error || before?.role !== 'user') return undefined;
  if (last.provider !== 'local' && last.provider !== 'tier0') return undefined;
  const clean = normalizePhrase(answer);
  if (!clean || clean.split(' ').length > 9 || /[؟?]/u.test(answer)) return undefined;
  if (!CORRECTION.test(clean) && (NEW_REQUEST.test(clean) || COMMAND.test(clean))) return undefined;
  const timed = DATE.test(normalizeEgyptian(answer)) || CLOCK.test(normalizeEgyptian(answer));
  if (last.pendingProposal) {
    // "خليها بعد بكرة" while the card still waits: a corrected card, not an edit of a saved item.
    return last.pendingProposal.status === 'pending' && CORRECTION.test(clean) && timed ? joinAnswer(before.text, answer) : undefined;
  }
  return QUESTION.test(normalizePhrase(last.text)) ? joinAnswer(before.text, answer) : undefined;
}
