import type { PendingProposal } from '../../types/dayrhythm';
import { countProposalItems, runtimeActionKeys } from '../../services/geminiSanitizer/proposalPayload';

const listKeys = [
  'actions', 'taskActions', 'medicationActions', 'creativeActions', 'habitActions', 'memoryActions',
  ...runtimeActionKeys,
] as const satisfies ReadonlyArray<keyof PendingProposal>;

/** The settings diff applies as one unit, so it is one checkbox. */
export const SETTINGS_ROW = 'settings';

export interface ProposalSelection {
  deselected: ReadonlySet<string>;
  toggle: (rowKey: string) => void;
  disabled?: boolean;
}

export const rowKey = (list: string, index: number) => `${list}:${index}`;

export function toggleRow(deselected: ReadonlySet<string>, key: string): Set<string> {
  const next = new Set(deselected);
  if (!next.delete(key)) next.add(key);
  return next;
}

/**
 * The proposal holding only the ticked rows. The source is never mutated, so row indices stay stable.
 * A finished card already holds just the rows that ran, so the old ticks no longer apply to it.
 */
export function selectProposal(proposal: PendingProposal, deselected: ReadonlySet<string>): PendingProposal {
  if (deselected.size === 0 || proposal.status !== 'pending') return proposal;
  const next: Record<string, unknown> = { ...proposal };
  for (const key of listKeys) {
    const list: readonly unknown[] | undefined = proposal[key];
    if (list) next[key] = list.filter((_, i) => !deselected.has(rowKey(key, i)));
  }
  if (deselected.has(SETTINGS_ROW)) {
    delete next.settingsPatchProposal;
    delete next.profileUpdates;
    delete next.appSettings;
  }
  return next as unknown as PendingProposal;
}

/** Number of checkboxes a card shows. */
export function countSelectableRows(proposal: PendingProposal): number {
  const hasSettings = Boolean(proposal.settingsPatchProposal || proposal.profileUpdates || proposal.appSettings);
  return countProposalItems(proposal, Number(hasSettings));
}
