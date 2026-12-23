/** Builds the approval card. Nothing here executes: the card's own Approve button is the only path to a change. */
import { extractPendingProposalFromFunctionCalls } from '../../services/geminiSanitizer/proposalExtractor';
import { countProposalItems } from '../../services/geminiSanitizer/proposalPayload';
import { validateGeminiScheduleProposal } from '../../services/geminiSanitizer/validateScheduleProposal';
import type { PendingProposal } from '../../types/dayrhythm';
import type { LocalReply } from '../router/localReply';
import { describeProposal } from './describeProposal';
import { listNames, todayOf, type LiveItem, type LocalState } from './liveState';
import { PROTECTED_SETTINGS } from './settingsKeys';

/** The card right under this line carries the exact details. */
export const CONFIRM = 'راجع التفاصيل دي، ومش هنفذ حاجة غير لما توافق.';

export function buildCard(
  tool: string, args: Record<string, unknown>, c: { state: LocalState; items: readonly LiveItem[]; nowMs: number },
): LocalReply | undefined {
  const { settingsSnapshot, day } = c.state;
  const proposal: PendingProposal | undefined = extractPendingProposalFromFunctionCalls([{ name: tool, args }], { settingsSnapshot, skipScheduleGuard: true });
  if (!proposal) return undefined;
  const settings = proposal.settingsPatchProposal;
  if (settings) {
    if (Object.keys(settings.patch).some((key) => PROTECTED_SETTINGS.has(key))) return undefined;
    if (!settings.diffs?.length) {
      const why = [...settings.errors ?? [], ...settings.warnings ?? []];
      return Object.keys((args.patch ?? {}) as object).length
        ? { text: why.length ? why.join(' ') : 'الإعداد ده مظبوط كده فعلًا، مافيش حاجة محتاجة تتغير.' } : undefined;
    }
  }
  if (settingsSnapshot?.lifeProfile) {
    // Checked here rather than inside the extractor, so a refused slot explains itself.
    // A task with no length is a moment, but the guard would read it as half an hour and refuse free slots.
    const timed = proposal.taskActions?.map((task) => ({ ...task, durationMin: task.durationMin ?? 5 }));
    const guarded = validateGeminiScheduleProposal({ ...proposal, ...(timed ? { taskActions: timed } : {}) }, {
      lifeProfile: settingsSnapshot.lifeProfile, freeWindows: settingsSnapshot.freeWindows,
      prayers: day?.prayers, plan: day?.plan, timeZone: c.state.timeZone,
    });
    if (!guarded.allowed) return { text: `ما ينفعش أحط ده في الوقت ده: ${guarded.refusalMessageAr ?? 'الوقت محجوز'}. قولّي وقت تاني يناسبك.` };
  }
  if (!countProposalItems(proposal)) return undefined;
  const summaryAr = describeProposal(proposal, {
    todayIso: todayOf(c.state, c.nowMs), knownLists: listNames(c.state),
    oldTitle: (id) => c.items.find((item) => item.id === id)?.title,
    isDone: (id) => Boolean(c.items.find((item) => item.id === id)?.done),
  });
  if (!summaryAr) return undefined;
  return { text: CONFIRM, pendingProposal: { ...proposal, summaryAr, status: 'pending' } };
}
