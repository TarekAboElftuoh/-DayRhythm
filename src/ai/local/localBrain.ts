/** Schema-constrained on-device fallback after Tier-0. */
import { extractPendingProposalFromFunctionCalls } from '../../services/geminiSanitizer/proposalExtractor';
import { countProposalItems } from '../../services/geminiSanitizer/proposalPayload';
import type { SettingsSnapshotContext } from '../../types/dayrhythm';
import type { GeminiDayState } from '../localReadState';
import { getAiAccount } from '../memory/accountScope';
import { replyToCommand, type LocalReply } from '../router/localReply';
import { NEGATION } from '../router/slotBuilders';
import { normalizeEgyptian } from '../egyptian/normalize';
import { isLocalPackReady } from './localPacks';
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
}

export const LOCAL_GATES = { tier2: true };
export const isLocalLlmReady = () => LOCAL_GATES.tier2 && isLocalPackReady();

/** Health, news and "why/who/how" questions never reach the small model. */
const KNOWLEDGE = /(?:^| )(?:مين|ليه|ازاي|اخد ايه|هل|نصيحه|علاج|صداع|وجع)(?: |$)/u;

function mayAskLocalModel(text: string): boolean {
  const clean = normalizeEgyptian(text);
  return !NEGATION.test(clean) && !KNOWLEDGE.test(clean);
}

export function llmTools(text: string): string[] {
  return mayAskLocalModel(text) ? [...LOCAL_LLM_TOOLS] : [];
}

export function getLocalBrain(turn: LocalTurn): { answer?: (signal: AbortSignal) => Promise<LocalReply | undefined> } | undefined {
  if (!isLocalLlmReady()) return undefined;
  const tools = llmTools(turn.text);
  if (!tools.length) return {};

  const toCard = (name: string, args: Record<string, unknown>): LocalReply | undefined => {
    const proposal = extractPendingProposalFromFunctionCalls([{ name, args }], { settingsSnapshot: turn.settingsSnapshot });
    if (!proposal || !countProposalItems(proposal)) return undefined;
    // The default summary is about calendars and tasks; keep it neutral for the other tools.
    const text = typeof args.summaryAr === 'string' && args.summaryAr ? args.summaryAr : 'راجع الإجراء وأكّده.';
    return { text, pendingProposal: { ...proposal, summaryAr: text, status: 'pending' } };
  };

  const answer = async (signal: AbortSignal): Promise<LocalReply | undefined> => {
    const account = getAiAccount();
    const round = await generateLocalRound({
      text: turn.text, tools, examples: examplesFor(tools),
      context: { ...turn, nowMs: Date.now(), activeAlertKey: turn.day?.runtime?.activeAlert?.occurrenceKey },
    }, AbortSignal.any([signal, account.signal]));
    const call = round.parts[0]?.functionCall;
    if (!call) return undefined;
    const args = call.args ?? {};
    return call.name.startsWith('get_')
      ? replyToCommand({ tool: call.name, args }, turn.day, undefined)
      : toCard(call.name, args);
  };

  return { answer };
}
