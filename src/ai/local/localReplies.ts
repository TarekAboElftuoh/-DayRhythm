/** Fixed Egyptian Arabic for every envelope that runs nothing. Facts come from live state or the knowledge base. */
import { addDaysIso } from '../../engines/hydration/hydrationDays';
import { greetingReply } from '../router/greetings';
import { renderHelp } from './appHelpKb';
import { renderClarify } from './localClarify';
import type { LocalEnvelope, ReadScope } from './localEnvelope';
import type { LocalState } from './liveState';
import { readWhen } from './localWhen';
import { answerQuestion } from './readAnswer';
import type { ReadTopic } from './readQuestion';

export const NEEDS_WEB = 'دي محتاجة إنترنت، والمساعد المحلي شغال من غيره. حوّل على Gemini من فوق وابعت السؤال تاني.';
export const UNSUPPORTED = 'ده بره اللي أقدر أعمله. أنا بساعدك في يومك جوه DayRhythm: المهام والمواعيد والعادات والأدوية والمية والتركيز.\nمثال: ورايا إيه النهارده؟';
export const NOT_VISIBLE = 'البيانات دي مش ظاهرة عندي دلوقتي. بصّ عليها في شاشتها في التطبيق.';

const TOPIC: Record<ReadScope, ReadTopic> = {
  today: 'day', tomorrow: 'day', schedule: 'day', tasks: 'tasks', habits: 'habits',
  meds: 'meds', water: 'water', prayers: 'prayers', focus: 'focus',
};

function readScope(scope: ReadScope, text: string, state: LocalState, nowMs: number): string {
  const { dateIso: said, todayIso } = readWhen(text, state, nowMs);
  // The day the user named wins over the model's pick.
  const dateIso = said ?? (scope === 'tomorrow' ? addDaysIso(todayIso, 1) : todayIso);
  return answerQuestion({ topics: [TOPIC[scope]], dateIso, anyDate: !said }, text, state, nowMs) ?? NOT_VISIBLE;
}

export function renderEnvelope(
  envelope: Exclude<LocalEnvelope, { kind: 'execute' }>, text: string, state: LocalState, nowMs: number,
): string {
  switch (envelope.kind) {
    case 'clarify': return envelope.missingField === 'am_pm'
      ? readWhen(text, state, nowMs).ask ?? renderClarify(envelope) : renderClarify(envelope);
    case 'read_data': return readScope(envelope.scope, text, state, nowMs);
    case 'app_help': return renderHelp(envelope.topic);
    case 'greeting': return greetingReply(text, nowMs);
    case 'needs_web': return NEEDS_WEB;
    case 'unsupported': return UNSUPPORTED;
  }
}
