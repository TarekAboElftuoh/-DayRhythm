/** Hybrid D2 after Tier-0: what `routeProviderTurn` calls as `local.classify` and `local.answer`. */
import { extractPendingProposalFromFunctionCalls } from '../../services/geminiSanitizer/proposalExtractor';
import { countProposalItems } from '../../services/geminiSanitizer/proposalPayload';
import type { SettingsSnapshotContext } from '../../types/dayrhythm';
import type { GeminiDayState } from '../localReadState';
import { getAiAccount } from '../memory/accountScope';
import { replyToCommand, type LocalReply } from '../router/localReply';
import { confidentTool, createSemanticRouter, ROUTER_THRESHOLDS, type RankedTool, type SemanticRouter } from '../router/semanticRouter';
import { buildSlots, NEGATION } from '../router/slotBuilders';
import { normalizeEgyptian } from '../egyptian/normalize';
import { embedTexts } from './embedClient';
import { readyPacks } from './localPacks';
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
  mayWait: boolean;
}

/**
 * A tier stays off until its accuracy gate in `ai-models.yml` passes (plan P4.5 and P4.9).
 * Off means Tier-0 + Gemini, exactly as before.
 */
export const LOCAL_GATES = { tier1: false, tier2: false };

/** Health, news and "why/who/how" questions never reach the small model. */
const KNOWLEDGE = /(?:^| )(?:مين|ليه|ازاي|اخد ايه|هل|نصيحه|علاج|صداع|وجع)(?: |$)/u;

let cached: { version: string; router: SemanticRouter } | undefined;

export function mayAskSmallModel(text: string): boolean {
  const clean = normalizeEgyptian(text);
  return !NEGATION.test(clean) && !KNOWLEDGE.test(clean);
}

/** The 1-2 tools whose schemas the small model is shown. None means it is not asked at all. */
export function llmTools(text: string, ranked: readonly RankedTool[]): string[] {
  if (!mayAskSmallModel(text)) return [];
  return ranked.filter(({ tool, score }) => score >= ROUTER_THRESHOLDS.llmFloor && LOCAL_LLM_TOOLS.has(tool))
    .slice(0, 2).map(({ tool }) => tool);
}

/** `undefined` when Pack 1 is not usable, so the caller behaves exactly as before. */
export function getLocalBrain(turn: LocalTurn, gates = LOCAL_GATES) {
  const packs = readyPacks();
  if (!gates.tier1 || !packs.router) return undefined;
  if (cached?.version !== packs.router) {
    cached = { version: packs.router, router: createSemanticRouter(embedTexts, packs.router) };
  }
  const { router } = cached;
  const slotContext = () => ({
    nowMs: Date.now(), timeZone: turn.timeZone, prayers: turn.day?.prayers, runtime: turn.day?.runtime,
    waking: turn.day ? { start: turn.day.plan.dayStartMin, end: turn.day.plan.bedtimeMin } : undefined,
  });

  const classify = async (_context: unknown, signal: AbortSignal): Promise<LocalReply | undefined> => {
    // The first use indexes the seeds. With the cloud available, do that behind this turn.
    if (!router.isReady() && !turn.mayWait) {
      void router.warm();
      return undefined;
    }
    const tool = confidentTool(await router.rank(turn.text, signal));
    const command = tool ? buildSlots(tool, turn.text, slotContext()) : undefined;
    if (!command) return undefined;
    if (command.tool.startsWith('get_')) return replyToCommand(command, turn.day, undefined);
    return toCard(command.tool, command.args);
  };

  const toCard = (name: string, args: Record<string, unknown>): LocalReply | undefined => {
    const proposal = extractPendingProposalFromFunctionCalls([{ name, args }], { settingsSnapshot: turn.settingsSnapshot });
    if (!proposal || !countProposalItems(proposal)) return undefined;
    // The default summary is about calendars and tasks; keep it neutral for the other tools.
    const text = typeof args.summaryAr === 'string' && args.summaryAr ? args.summaryAr : 'راجع الإجراء وأكّده.';
    return { text, pendingProposal: { ...proposal, summaryAr: text, status: 'pending' } };
  };

  const answer = async (_context: unknown, signal: AbortSignal): Promise<LocalReply | undefined> => {
    const tools = llmTools(turn.text, await router.rank(turn.text, signal));
    if (!tools.length) return undefined;
    const account = getAiAccount();
    const round = await generateLocalRound({
      text: turn.text, tools, examples: await examplesFor(tools),
      context: { ...turn, nowMs: Date.now(), activeAlertKey: turn.day?.runtime?.activeAlert?.occurrenceKey },
    }, AbortSignal.any([signal, account.signal]));
    const call = round.parts[0]?.functionCall;
    if (!call) return undefined;
    const args = call.args ?? {};
    return call.name.startsWith('get_')
      ? replyToCommand({ tool: call.name, args }, turn.day, undefined)
      : toCard(call.name, args);
  };

  // Decided per turn: offering `answer` lets Auto cut a slow cloud reply, so only when the model may help.
  return { classify, ...(gates.tier2 && packs.llm && mayAskSmallModel(turn.text) ? { answer } : {}) };
}
