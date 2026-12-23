/** The on-device assistant after Tier-0: answers from live state, proposes cards, or chats. It never executes. */
import { EXTRA_ACTION } from '../router/commandPatterns';
import { getAiAccount } from '../memory/accountScope';
import { replyToCommand, type LocalReply } from '../router/localReply';
import { NEGATION } from '../router/slotBuilders';
import { normalizeEgyptian, normalizePhrase } from '../egyptian/normalize';
import { asksMedicineIntake, ASK_DOCTOR, chatLocally, REPHRASE, type ChatPair } from './localChat';
import { greetBack, isCasualChat } from '../router/greetings';
import { buildCard } from './localCard';
import { localErrorText, LocalLlmError } from './localErrors';
import { examplesFor } from './localExamples';
import { isLocalPackReady, needsReplyEnvelope } from './localPacks';
import { finishArgs } from './localArgs';
import { generateLocalRound } from './localProvider';
import { ALL_SECTIONS, buildSnapshot } from './localSnapshot';
import { chooseTools, REMEMBER } from './localTools';
import { FIELD_GUIDE, inquiryReply, missingName } from '../router/inquiry';
import { COMMAND } from './localVerbs';
import { indexItems, todayOf, type LocalState } from './liveState';
import { answerQuestion } from './readAnswer';
import { matchReadQuestion } from './readQuestion';
import { answerRead, answerSettingQuestion } from './readTool';
import { resolveClauses } from './localMulti';
import { hasSecondCommand, splitClauses } from '../router/multiIntent';
import { resolveTaskListMove } from './taskListMove';

export interface LocalTurn extends LocalState {
  text: string;
  /** Set in Local mode, where nothing answers after this model: it must chat, or say exactly what failed. */
  chat?: readonly ChatPair[];
  /** Instant commands, tried on each half of a two-command message before the model. */
  tierZero?: (part: string) => LocalReply | undefined;
}

export type LocalBrainReply = LocalReply & { error?: boolean; retryPrompt?: string };
type Answer = (signal: AbortSignal) => Promise<LocalBrainReply | undefined>;

/** The long tool prompt was refused, not the engine: the much shorter chat prompt may still work. */
const ROUTING_ONLY = new Set(['context_length', 'http', 'http_400']);
const CHAT_SNAPSHOT_CHARS = 2_200 - FIELD_GUIDE.length;
const REST_LATER = 'ده أول طلب بس، ابعت الباقي في رسالة لوحده.';

export const LOCAL_GATES = { tier2: true };
export const isLocalLlmReady = () => LOCAL_GATES.tier2 && isLocalPackReady();

/** Prayer times and windows are read-only here, whichever words ask for a change. «العشا» alone is also dinner. */
const PRAYER_CHANGE = /(?:^| )(?:و|ف)?(?:ت)?(?:خلي|غير|عدل|زود|قلل|قدم|اخر|اجل|ظبط|اظبط|انقل|طول|قصر)(?:لي)? (?:(?:مواقيت|ميعاد|معاد|موعد|وقت|مده|صمت) )?(?:ال)?(?:صلاه|صلوات|اذان|فجر|ضهر|ظهر|عصر|مغرب)(?= |$)/u;
const PRAYER_FIXED = 'مواقيت الصلاة ومدتها ثابتة ومحمية، ومش بتتغير من الشات. أقدر أقولك المواقيت، أو أحط أي مهمة قبل الصلاة أو بعدها.';

/** Health, news and "why/who/how" questions are never commands. Local mode answers them in guarded free chat. */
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
  const reply = inquiryReply(text) ?? missingName(text);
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

  /** `none`: the model saw no command. Nothing: it saw one, but the details are unusable. */
  const runTool = async (signal: AbortSignal): Promise<LocalReply | 'none' | undefined> => {
    const round = await generateLocalRound({
      text, tools, examples: examplesFor(tools, todayOf(turn, nowMs)), context: { ...turn, nowMs, settings, certain, items },
    }, signal);
    const call = round.parts[0]?.functionCall;
    if (!call) return round.declined ? 'none' : undefined;
    const args = call.args ?? {};
    if (call.name.startsWith('get_') || call.name === 'search_memory') {
      return (await answerRead(call.name, args, text, turn, nowMs)) ?? replyToCommand({ tool: call.name, args }, turn.day, undefined);
    }
    const fixed = finishArgs(call.name, args, { text, state: turn, items, nowMs });
    if ('ask' in fixed) return { text: fixed.ask };
    if ('say' in fixed) return { text: fixed.say };
    const card = buildCard(call.name, fixed.args, { state: turn, items, nowMs });
    const single = Object.values(fixed.args).every((value) => !Array.isArray(value) || value.length < 2);
    return card?.pendingProposal && single && (EXTRA_ACTION.test(normalizeEgyptian(text)) || hasSecondCommand(text))
      ? { ...card, text: `${card.text}\n${REST_LATER}` } : card;
  };

  const converse = async (history: readonly ChatPair[], signal: AbortSignal): Promise<LocalBrainReply> => {
    if (asksMedicineIntake(text) && !COMMAND.test(normalizeEgyptian(text))) return { text: ASK_DOCTOR };
    if (tools.length) {
      try {
        const done = await runTool(signal);
        // A command with unusable details must not reach free chat, which could pretend it was done.
        if (done !== 'none') return done ?? { text: REPHRASE };
      } catch (error) {
        if (error instanceof LocalLlmError && error.code === 'invalid_json') return { text: REPHRASE };
        if (!(error instanceof LocalLlmError && ROUTING_ONLY.has(error.code))) throw error;
      }
      signal.throwIfAborted();
    }
    const snapshot = buildSnapshot({
      text, state: turn, items, nowMs, sections: ALL_SECTIONS, aliases: false, maxChars: CHAT_SNAPSHOT_CHARS,
    });
    return { text: await chatLocally({
      text, history, nowMs, timeZone: turn.timeZone, snapshot, envelope: needsReplyEnvelope(),
    }, signal) };
  };

  const answer: Answer = async (outer) => {
    const signal = AbortSignal.any([outer, getAiAccount().signal]);
    if (!turn.chat) {
      const done = await runTool(signal);
      return done === 'none' ? undefined : done;
    }
    try {
      return await converse(turn.chat, signal);
    } catch (error) {
      signal.throwIfAborted();
      return { text: localErrorText(error), error: true, retryPrompt: text };
    }
  };

  return { answer };
}
