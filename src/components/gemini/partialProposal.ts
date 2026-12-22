import type { PendingProposal, PersistedChatMessage } from '../../types/dayrhythm';

/** After a partial failure the card keeps only what did not run, so a second confirm cannot repeat writes. */
export function keepUnfinished(
  messages: PersistedChatMessage[],
  msgId: string,
  done: ReadonlyArray<keyof PendingProposal>
): PersistedChatMessage[] {
  if (done.length === 0) return messages;
  return messages.map((m) => {
    if (m.id !== msgId || !m.pendingProposal) return m;
    const pendingProposal: PendingProposal = { ...m.pendingProposal };
    for (const key of done) delete pendingProposal[key];
    pendingProposal.actions ??= [];
    return { ...m, pendingProposal };
  });
}
