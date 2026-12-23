/** The on-device assistant after Tier-0: answers from live state or proposes cards. It never executes. */
import { EXTRA_ACTION } from '../router/commandPatterns';
import { getAiAccount } from '../memory/accountScope';
import { replyToCommand, type LocalReply } from '../router/localReply';
import { NEGATION } from '../router/slotBuilders';
import { normalizeEgyptian, normalizePhrase } from '../egyptian/normalize';
import { asksForHelp, APP_HELP } from '../router/appHelp';
import { asksMedicineIntake, ASK_DOCTOR, REPHRASE, type ChatPair } from './localChat';
import { greetBack, isCasualChat } from '../router/greetings';
import { buildCard } from './localCard';
import { numbersIn } from './localDetails';
import type { EnvelopeKind, LocalCall } from './localEnvelope';
import { localErrorText } from './localErrors';
import { examplesFor } from './localExamples';
import { isLocalPackReady } from './localPacks';
import { finishArgs } from './localArgs';
import { generateLocalRound } from './localProvider';
import { renderEnvelope } from './localReplies';
import { chooseTools, REMEMBER } from './localTools';
import { inquiryReply, missingName } from '../router/inquiry';
import { COMMAND } from './localVerbs';
import { indexItems, todayOf, type LocalState } from './liveState';
import { answerQuestion } from './readAnswer';
import { matchReadQuestion } from './readQuestion';
import { answerRead, answerSettingQuestion } from './readTool';
import { resolveClauses } from './localMulti';
import { commandCount, hasSecondCommand, splitClauses } from '../router/multiIntent';
import { readWhen } from './localWhen';
import { resolveTaskListMove } from './taskListMove';

export interface LocalTurn extends LocalState {
  text: string;
  /** Set in Local mode, where nothing answers after this model: it must reply, or say exactly what failed. */
  chat?: readonly ChatPair[];
  /** Instant commands, tried on each half of a two-command message before the model. */
  tierZero?: (part: string) => LocalReply | undefined;
}

export type LocalBrainReply = LocalReply & { error?: boolean; retryPrompt?: string };
type Answer = (signal: AbortSignal) => Promise<LocalBrainReply | undefined>;

const TO_GEMINI: ReadonlySet<EnvelopeKind> = new Set<EnvelopeKind>(['greeting', 'needs_web', 'unsupported']);
const ONE_BY_ONE = 'عشان التفاصيل ما تتلخبطش، ابعت كل طلب في رسالة لوحده.';
const REST_LATER = 'ده أول طلب بس، ابعت الباقي في رسالة لوحده.';

export const LOCAL_GATES = { tier2: true };
export const isLocalLlmReady = () => LOCAL_GATES.tier2 && isLocalPackReady();

/** Prayer times and windows are read-only here, whichever words ask for a change. «العشا» alone is also dinner. */
const PRAYER_CHANGE = /(?:^| )(?:و|ف)?(?:ت)?(?:خلي|غير|عدل|زود|قلل|قدم|اخر|اجل|ظبط|اظبط|انقل|طول|قصر)(?:لي)? (?:(?:مواقيت|ميعاد|معاد|موعد|وقت|مده|صمت) )?(?:ال)?(?:صلاه|صلوات|اذان|فجر|ضهر|ظهر|عصر|مغرب)(?= |$)/u;
const PRAYER_FIXED = 'مواقيت الصلاة ومدتها ثابتة ومحمية، ومش بتتغير من الشات. أقدر أقولك المواقيت، أو أحط أي مهمة قبل الصلاة أو بعدها.';

/** Health, news and "why/who/how" questions are never commands. Without a tool on offer they can only get a fixed reply. */
const KNOWLEDGE = /(?:^| )(?:مين|ليه|ازاي|اخد ايه|هل|نصيحه|علاج|صداع|وجع)(?: |$)/u;
const ALWAYS_TALK = /(?:^| )(?:ليه|ازاي|مين|اخد ايه|تنصح|تنصحني|تنصحيني|نصيحه|رايك|اقترح|اقترحلي|تقترح|احسن|افضل|انسب)(?: |$)/u;

function mayAskLocalModel(text: string): boolean {
  const clean = normalizeEgyptian(text).replace(/[؟?!.،,]+/gu, ' ').replace(/\s+/g, ' ').trim();
  if (REMEMBER.test(clean)) return true;
  if (NEGATION.test(clean)) return false;
  if (ALWAYS_TALK.test(clean)) return false;
  return !KNOWLEDGE.test(clean) || COMMAND.test(clean);
}

export function llmTools(text: string): string[] {
  return !inquiryReply(text) && !missingName(text) && mayAskLocalModel(text) ? chooseTools(text).tools : [];
}

export function getLocalBrain(turn: LocalTurn): { answer?: Answer } | undefined {
  if (!isLocalLlmReady()) return undefined;
  const parts = splitClauses(turn.text);
  if (!parts) return singleBrain(turn);
  const reply = inquiryReply(turn.text);
  if (reply) return { answer: async () => ({ text: reply }) };
  const localOnly = Boolean(turn.chat);
  return { answer: async (outer) => {
    const signal = AbortSignal.any([outer, getAiAccount().signal]);
    try {
      return await resolveClauses(parts, async (text) => turn.tierZero?.(text)
        ?? singleBrain({ ...turn, text, chat: undefined }).answer?.(signal), localOnly);
    } catch (error) {
      signal.throwIfAborted();
      if (!localOnly) throw error;
      return { text: localErrorText(error), error: true, retryPrompt: turn.text };
    }
  } };
}

function singleBrain(turn: LocalTurn): { answer?: Answer } {
  const nowMs = Date.now();
  const { text } = turn;
  const reply = inquiryReply(text) ?? missingName(text) ?? (asksForHelp(text) ? APP_HELP : undefined);
  if (reply) return { answer: async () => ({ text: reply }) };
  const question = matchReadQuestion(text, turn, nowMs);
  const known = PRAYER_CHANGE.test(normalizePhrase(text)) ? PRAYER_FIXED : question ? answerQuestion(question, text, turn, nowMs) : answerSettingQuestion(text, turn);
  if (known) return { answer: () => Promise.resolve({ text: known }) };
  const greeting = turn.chat && greetBack(text, nowMs);
  if (greeting) return { answer: () => Promise.resolve({ text: greeting }) };

  const items = indexItems(turn, nowMs);
  const move = resolveTaskListMove(text, turn);
  if (move) {
    return { answer: async () => 'ask' in move ? { text: move.ask }
      : buildCard('propose_task_actions', { taskActions: [move.task] }, { state: turn, items, nowMs }) };
  }
  const { tools, settings, certain } = !isCasualChat(text) && mayAskLocalModel(text)
    ? chooseTools(text, items) : { tools: [], settings: [], certain: false };
  if (!tools.length && !turn.chat) return {};

  /** One validated call as a card, an answer or a question. */
  const runCall = async ({ tool, args }: LocalCall, shared: boolean): Promise<LocalReply | undefined> => {
    if (tool.startsWith('get_') || tool === 'search_memory') {
      return (await answerRead(tool, args, text, turn, nowMs)) ?? replyToCommand({ tool, args }, turn.day, undefined);
    }
    const fixed = finishArgs(tool, args, { text, state: turn, items, nowMs, shared });
    if ('ask' in fixed) return { text: fixed.ask };
    if ('say' in fixed) return { text: fixed.say };
    const card = buildCard(tool, fixed.args, { state: turn, items, nowMs });
    const single = Object.values(fixed.args).every((value) => !Array.isArray(value) || value.length < 2);
    return card?.pendingProposal && single && !shared && (EXTRA_ACTION.test(normalizeEgyptian(text)) || hasSecondCommand(text))
      ? { ...card, text: `${card.text}\n${REST_LATER}` } : card;
  };

  const runCalls = async (calls: readonly LocalCall[]): Promise<LocalReply | undefined> => {
    if (calls.length < 2) return runCall(calls[0], false);
    // One day or number in a message that could not be split belongs to one half only, and nobody knows which.
    const when = readWhen(text, turn, nowMs);
    if (when.hintsDate || when.hintsTime || when.spanMin || when.recurrence || numbersIn(text).size || commandCount(text) > 2) {
      return { text: ONE_BY_ONE };
    }
    const replies: LocalReply[] = [];
    for (const call of calls) {
      const reply = await runCall(call, true);
      if (!reply?.pendingProposal) return reply;
      replies.push(reply);
    }
    const [first, ...more] = replies;
    return { ...first, more };
  };

  const answer: Answer = async (outer) => {
    const signal = AbortSignal.any([outer, getAiAccount().signal]);
    const localOnly = Boolean(turn.chat);
    if (localOnly && asksMedicineIntake(text) && !COMMAND.test(normalizeEgyptian(text))) return { text: ASK_DOCTOR };
    try {
      const { envelope } = await generateLocalRound({
        text, tools, examples: examplesFor(tools, todayOf(turn, nowMs)), context: { ...turn, nowMs, settings, certain, items },
      }, signal);
      signal.throwIfAborted();
      // In Auto, Gemini answers whatever this model cannot.
      if (envelope && !localOnly && TO_GEMINI.has(envelope.kind)) return undefined;
      const reply = envelope?.kind === 'execute' ? await runCalls(envelope.calls)
        : envelope && { text: renderEnvelope(envelope, text, turn, nowMs) };
      return reply ?? (localOnly ? { text: REPHRASE } : undefined);
    } catch (error) {
      signal.throwIfAborted();
      if (!localOnly) throw error;
      return { text: localErrorText(error), error: true, retryPrompt: text };
    }
  };

  return { answer };
}
