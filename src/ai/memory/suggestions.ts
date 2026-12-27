/**
 * Inline memory suggestion: Gemini's memory-only `add` proposal inside a normal reply.
 * Nothing is stored while it is `suggested`; «حفظ» runs the normal proposal executor,
 * «لأ» records the refusal and cancels the proposal.
 */
import type { PendingProposal } from '../../types/dayrhythm';
import { dismissSuggestion } from './dismissedSuggestions';
import { proposalCommand } from './learnFromProposal';

export type MemorySuggestionState = 'suggested' | 'accepted' | 'dismissed';

export interface MemorySuggestion {
  texts: string[];
  state: MemorySuggestionState;
}

const STATE = { pending: 'suggested', confirmed: 'accepted', cancelled: 'dismissed' } as const;

export function extractMemorySuggestion(proposal: PendingProposal): MemorySuggestion | null {
  const keys = Object.keys(proposalCommand(proposal).args);
  const actions = proposal.memoryActions ?? [];
  if (keys.length !== 1 || keys[0] !== 'memoryActions' || actions.some((a) => a.operation !== 'add')) return null;
  const texts = actions.map((a) => a.ruleText.trim()).filter(Boolean);
  return texts.length ? { texts, state: STATE[proposal.status] } : null;
}

/** Call on «لأ»; a settled suggestion cannot change its answer. */
export function refuseMemorySuggestion(proposal: PendingProposal): void {
  const suggestion = extractMemorySuggestion(proposal);
  if (suggestion?.state === 'suggested') suggestion.texts.forEach(dismissSuggestion);
}
