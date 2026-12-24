import { expect, it } from 'vitest';
import {
  firstTokenMsFor,
  GEMINI_CHAT_FIRST_TOKEN_TIMEOUT_MS,
  GEMINI_SEARCH_FIRST_TOKEN_TIMEOUT_MS,
  routeForChat,
  thinkingConfigFor,
} from './modelRouter';

it('sets the action, fast, and search first-token timeouts', () => {
  expect(firstTokenMsFor('action')).toBe(13_000);
  expect(firstTokenMsFor('fast')).toBe(10_000);
  expect(GEMINI_CHAT_FIRST_TOKEN_TIMEOUT_MS).toBe(firstTokenMsFor('action'));
  expect(GEMINI_SEARCH_FIRST_TOKEN_TIMEOUT_MS).toBe(15_000);
});

it.each(['action', 'fast'] as const)('caps hydrogen thinking on the %s route', (route) => {
  expect(thinkingConfigFor('gemini-4-hydrogen', route)).toEqual({ thinkingLevel: 'low' });
});

it('keeps Gemini 3.6 route-specific thinking', () => {
  expect(thinkingConfigFor('gemini-3.6-flash', 'action')).toEqual({ thinkingLevel: 'low' });
  expect(thinkingConfigFor('gemini-3.6-flash', 'fast')).toEqual({ thinkingLevel: 'minimal' });
  expect(thinkingConfigFor('gemini-2.5-flash', 'action')).toBeUndefined();
});

it.each([
  'explain my schedule', 'what is my next dose', 'what is on my tasks/meds',
  'explain tasks', 'what is on the meds list', 'ازيك، ضيف مهمة', 'ايه الاخبار ؟', 'تمام', 'ماشي', 'أيوه',
])('keeps full context for %s', (message) => {
  expect(routeForChat(message)).toBe('action');
});

it.each([
  'what is photosynthesis', 'ازيك', 'عامل ايه', 'تصبح على خير', 'تسلم', 'good morning',
])('uses the fast route for %s', (message) => {
  expect(routeForChat(message)).toBe('fast');
});
