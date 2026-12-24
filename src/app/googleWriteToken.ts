import type { CalendarActionProposal } from '../types/dayrhythm';
import { GOOGLE_SESSION_EXPIRED_AR } from '../utils/appHelpers/googleActions';

type ShowToast = (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;

/** Ids minted locally (demo list, offline queue, optimistic create) never exist on Google. */
const isRealGoogleEventId = (id: string | undefined): boolean => Boolean(id) && !/^(chat-|queued-|created_)/.test(id!);

/**
 * Token for a calendar write, renewed if expired. null = apply to the local preview list.
 * A real Google event without a token fails loudly: it must never be written into that list.
 */
export async function calendarWriteToken(
  actions: CalendarActionProposal[],
  getToken: () => Promise<string | null>,
  showToast: ShowToast,
  options?: { signedIn?: boolean }
): Promise<string | null> {
  const token = await getToken();
  if (token) return token;
  const signedIn = Boolean(options?.signedIn);
  if (!signedIn && !actions.some((a) => isRealGoogleEventId(a.eventId))) return null;
  if (!signedIn) showToast(GOOGLE_SESSION_EXPIRED_AR, 'error');
  throw Object.assign(new Error(GOOGLE_SESSION_EXPIRED_AR), { toastShown: !signedIn, status: 401 });
}

/** Surfaces a failed write once: errors that already raised a toast are skipped. */
export function toastWriteError(err: unknown, showToast: ShowToast): void {
  if ((err as { toastShown?: boolean } | null)?.toastShown) return;
  // A rejected session is renewed in the background and the edit is kept: nothing to ask the user.
  if (err instanceof Error && err.message === GOOGLE_SESSION_EXPIRED_AR) return;
  showToast(err instanceof Error && err.message ? err.message : 'تعذر حفظ التعديل في Google', 'error');
}
