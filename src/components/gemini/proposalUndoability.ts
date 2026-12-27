import type { PendingProposal } from '../../types/dayrhythm';

/**
 * Mirrors `aiUndoLog.ts` / `useProposalActions.ts` to tell before confirmation
 * whether at least one selected action on a proposal card supports one-tap undo.
 */
export function hasUndoableProposalAction(proposal: PendingProposal): boolean {
  if (proposal.actions.some((a) => a.operation === 'create')) return true;
  if ((proposal.taskActions?.length ?? 0) > 0) return true;
  if (proposal.medicationActions?.some((a) => {
    const op: string = a.operation;
    return op === 'add' || op === 'mark_taken' || op === 'skip_dose';
  })) return true;
  if (proposal.creativeActions?.some((a) => a.operation === 'add')) return true;
  if (proposal.habitActions?.some((a) => a.operation === 'add' || a.operation === 'toggle_today')) return true;
  if (proposal.hydrationActions?.some((a) => a.operation === 'add_cups' && !a.dateIso)) return true;
  return false;
}
