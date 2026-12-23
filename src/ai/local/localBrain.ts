/** Schema-constrained on-device fallback after Tier-0. */
import { extractPendingProposalFromFunctionCalls } from '../../services/geminiSanitizer/proposalExtractor';
import { countProposalItems } from '../../services/geminiSanitizer/proposalPayload';
import type { SettingsSnapshotContext } from '../../types/dayrhythm';
import type { GeminiDayState } from '../localReadState';
import { getAiAccount } from '../memory/accountScope';
import { replyToCommand, type LocalReply } from '../router/localReply';
import { NEGATION } from '../router/slotBuilders';
import { normalizeEgyptian } from '../egyptian/normalize';
import { chatLocally, isCasualChat, REPHRASE, type ChatPair } from './localChat';
import { localErrorText, LocalLlmError } from './localErrors';
import { isLocalPackReady, needsReplyEnvelope } from './localPacks';
import { examplesFor } from './localExamples';
import type { LocalPromptContext } from './localPrompt';
import { generateLocalRound } from './localProvider';
import { LOCAL_LLM_TOOLS } from './toolJsonSchema';

export interface LocalTurn {
  text: string;
  timeZone: string;
  day?: GeminiDayState;
  settingsSnapshot?: SettingsSnapshotContext;
  events: LocalPromptContext['events'];
  tasks: LocalPromptContext['tasks'];
  medications: LocalPromptContext['medications'];
  habits: LocalPromptContext['habits'];
  creative: LocalPromptContext['creative'];
  /** Set in Local mode, where nothing answers after this model: it must chat, or say exactly what failed. */
  chat?: readonly ChatPair[];
}

export type LocalBrainReply = LocalReply & { error?: boolean; retryPrompt?: string };
type Answer = (signal: AbortSignal) => Promise<LocalBrainReply | undefined>;

/** The long tool prompt was refused, not the engine: the much shorter chat prompt may still work. */
const ROUTING_ONLY = new Set(['context_length', 'http', 'http_400']);

export const LOCAL_GATES = { tier2: true };
export const isLocalLlmReady = () => LOCAL_GATES.tier2 && isLocalPackReady();

/** Health, news and "why/who/how" questions are never commands. Local mode answers them in guarded free chat. */
const KNOWLEDGE = /(?:^| )(?:مين|ليه|ازاي|اخد ايه|هل|نصيحه|علاج|صداع|وجع)(?: |$)/u;

function mayAskLocalModel(text: string): boolean {
  const clean = normalizeEgyptian(text);
  return !NEGATION.test(clean) && !KNOWLEDGE.test(clean);
}

export function llmTools(text: string): string[] {
  return mayAskLocalModel(text) ? [...LOCAL_LLM_TOOLS] : [];
}

export function getLocalBrain(turn: LocalTurn): { answer?: Answer } | undefined {
  if (!isLocalLlmReady()) return undefined;
  const tools = isCasualChat(turn.text) ? [] : llmTools(turn.text);
  if (!tools.length && !turn.chat) return {};

  const toCard = (name: string, args: Record<string, unknown>): LocalReply | undefined => {
    const proposal = extractPendingProposalFromFunctionCalls([{ name, args }], { settingsSnapshot: turn.settingsSnapshot });
    if (!proposal || !countProposalItems(proposal)) return undefined;
    // The default summary is about calendars and tasks; keep it neutral for the other tools.
    const text = typeof args.summaryAr === 'string' && args.summaryAr ? args.summaryAr : 'راجع الإجراء وأكّده.';
    return { text, pendingProposal: { ...proposal, summaryAr: text, status: 'pending' } };
  };

  /** `none`: the model saw no command. Nothing: it saw one, but the details are unusable. */
  const runTool = async (signal: AbortSignal): Promise<LocalReply | 'none' | undefined> => {
    const round = await generateLocalRound({
      text: turn.text, tools, examples: examplesFor(tools),
      context: { ...turn, nowMs: Date.now(), activeAlertKey: turn.day?.runtime?.activeAlert?.occurrenceKey },
    }, signal);
    const call = round.parts[0]?.functionCall;
    if (!call) return round.declined ? 'none' : undefined;
    const args = call.args ?? {};
    return call.name.startsWith('get_')
      ? replyToCommand({ tool: call.name, args }, turn.day, undefined)
      : toCard(call.name, args);
  };

  const converse = async (history: readonly ChatPair[], signal: AbortSignal): Promise<LocalBrainReply> => {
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
    return { text: await chatLocally({
      text: turn.text, history, nowMs: Date.now(), timeZone: turn.timeZone, envelope: needsReplyEnvelope(),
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
      return { text: localErrorText(error), error: true, retryPrompt: turn.text };
    }
  };

  return { answer };
}
