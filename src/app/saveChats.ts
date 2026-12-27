import type { PersistedChatMessage } from '../types/dayrhythm';
import { sanitizePersistedChats } from '../services/api/chatMessages';
import { CHAT_STORAGE_KEY, hasActiveSignedInSession, WELCOME_MESSAGE } from '../utils/appHelpers/storage';
import { writeStorage } from '../utils/persistedSetter';

/** Chat history is cached for signed-in sessions only. */
export function saveChats(messages: PersistedChatMessage[]): void {
  if (!hasActiveSignedInSession()) return;
  writeStorage(CHAT_STORAGE_KEY, JSON.stringify(sanitizePersistedChats(messages, WELCOME_MESSAGE).slice(-100)));
}
