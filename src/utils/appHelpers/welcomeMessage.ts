import type { PersistedChatMessage } from '../../types/dayrhythm';
import { sanitizePersistedChats } from '../../services/api/chatMessages';

export const CHAT_STORAGE_KEY = 'dayrhythm_gemini_chats_v1';

export const WELCOME_MESSAGE: PersistedChatMessage = {
  id: 'welcome-1',
  role: 'model',
  mode: 'chat',
  text: 'أهلًا بك في «إيقاع اليوم»، كيف أساعدك في تنظيم يومك؟',
};

export function loadSavedChats(): PersistedChatMessage[] {
  try {
    const raw = localStorage.getItem(CHAT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return sanitizePersistedChats(parsed, WELCOME_MESSAGE);
    }
  } catch {
    try {
      localStorage.removeItem(CHAT_STORAGE_KEY);
    } catch {
      // ignore storage cleanup error
    }
  }
  return [WELCOME_MESSAGE];
}
