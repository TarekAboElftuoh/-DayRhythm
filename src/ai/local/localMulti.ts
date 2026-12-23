/** Two commands in one message: two cards, or one question and no card at all. Nothing is half-done. */
import type { PersistedChatMessage } from '../../types/dayrhythm';
import type { LocalReply } from '../router/localReply';
import { LocalLlmError } from './localErrors';

/** The follow-up reader looks for this, so the answer reaches the right half. */
export const ABOUT = /^بخصوص «([^»]+)»: /u;
const SEPARATELY = ' ابعت كل طلب في رسالة لوحده.';

export async function resolveClauses(
  parts: readonly string[], resolve: (part: string) => Promise<LocalReply | undefined>, localOnly: boolean,
): Promise<LocalReply | undefined> {
  const replies: LocalReply[] = [];
  for (const part of parts) {
    const reply = await resolve(part).catch((error: unknown) => {
      if (error instanceof LocalLlmError && error.code === 'invalid_json') return undefined;
      throw error;
    });
    if (reply?.pendingProposal) {
      replies.push(reply);
      continue;
    }
    if (reply) {
      const tail = /[؟?]\s*$/u.test(reply.text) ? '' : SEPARATELY;
      return { text: `بخصوص «${part}»: ${reply.text}${tail}` };
    }
    // In Auto, Gemini gets the whole message instead.
    return localOnly ? { text: `مش فاهم «${part}» بالظبط، فما جهزتش أي بطاقة. اكتب الطلب بتفاصيل أوضح.${SEPARATELY}` } : undefined;
  }
  const [first, ...more] = replies;
  return { ...first, more };
}

/** One chat message per card, so each is approved or rejected on its own. */
export function replyMessages(
  reply: LocalReply & Pick<PersistedChatMessage, 'error' | 'retryPrompt'>, id: string,
  provider: PersistedChatMessage['provider'],
): PersistedChatMessage[] {
  const { more = [], ...first } = reply;
  const now = Date.now();
  return [first, ...more].map((part, i) => ({
    ...part, id: i ? `${id}-${i + 1}` : id, role: 'model', mode: 'chat', provider,
    createdAtIso: new Date(now + i).toISOString(),
  }));
}
