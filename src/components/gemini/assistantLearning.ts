import type { PendingProposal, PersistedChatMessage } from '../../types/dayrhythm';
import { getAiAccount, isAiAccount, subscribeAiAccount } from '../../ai/memory/accountScope';
import { saveAlias } from '../../ai/memory/aliasStore';
import { saveStyleExample } from '../../ai/memory/styleStore';
import { recordConfirmedTurn } from '../../ai/memory/rollingContext';
import { learnFromProposal, proposalCommand, type LearningOffer } from '../../ai/router/learnFromProposal';
import { sortChatMessagesChronologically } from '../../services/api/chatMessages';
import { resolveMyDeviceId } from '../../utils/deviceHelpers';

const offers = new Map<string, LearningOffer>();
const subscribers = new Set<() => void>();
const emit = () => subscribers.forEach((subscriber) => subscriber());
subscribeAiAccount(() => { offers.clear(); emit(); });

export const getLearningOffer = (id: string) => offers.get(id);

export function subscribeLearningOffers(subscriber: () => void): () => void {
  subscribers.add(subscriber);
  return () => { subscribers.delete(subscriber); };
}

export function confirmedAssistantProposal(id: string, proposal: PendingProposal, messages: PersistedChatMessage[]): void {
  const account = getAiAccount();
  if (!account.uid) return;
  const ordered = sortChatMessagesChronologically(messages.filter((msg) => msg.mode === 'chat'));
  const index = ordered.findIndex((message) => message.id === id);
  if (index < 0) return;
  const phrase = ordered.slice(0, index).findLast((msg) => msg.role === 'user')?.text;
  if (!phrase) return;
  const command = proposalCommand(proposal);
  const original = ordered[index].pendingProposal;
  const edited = Boolean(original && JSON.stringify(proposalCommand(original)) !== JSON.stringify(command));
  recordConfirmedTurn(account, id, phrase, proposal.summaryAr, resolveMyDeviceId());
  const offer = learnFromProposal(account, phrase, command, edited);
  if (offer) { offers.set(id, offer); emit(); }
}

export async function acceptLearningOffer(id: string): Promise<void> {
  const offer = offers.get(id);
  const account = getAiAccount();
  if (!offer) return;
  try {
    const saved = offer.kind === 'alias'
      ? await saveAlias(offer.phrase, offer.command)
      : await saveStyleExample(offer.phrase, offer.command, offer.kind);
    if (saved && isAiAccount(account) && offers.get(id) === offer) { offers.delete(id); emit(); }
  } catch { /* keep the offer available if the save could not be started */ }
}
