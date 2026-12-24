import { hasPermanentLink, type FreshAccessToken } from './googleOfflineAccess';
import { getAndroidBridge, getBridgeWindow } from './nativeBridgeTypes';

/**
 * Silent Google token from the phone's own Google account (Play services AuthorizationClient).
 * It never shows a screen: when Google wants the user, the answer is simply "no token".
 */
const TIMEOUT_MS = 8_000;
/** Renewal is retried every minute, so a refusal must not wake Play services each time. */
const RETRY_AFTER_MS = 5 * 60_000;
/** Play services does not report the lifetime. Tokens last an hour; an early 401 also fetches a new one. */
const ASSUMED_LIFETIME_SEC = 3_000;

let inFlight: { email: string; result: Promise<FreshAccessToken | null> } | null = null;
let refused = { email: '', untilMs: 0 };
let seq = 0;

export const canRenewNatively = (): boolean => typeof getAndroidBridge()?.requestGoogleAccessToken === 'function';

/** True when this device can renew the Google session without asking the user. */
export const canRenewSilently = (uid?: string | null): boolean => hasPermanentLink(uid) || canRenewNatively();

export function requestNativeGoogleToken(
  email: string | null | undefined, options?: { retryNow?: boolean }
): Promise<FreshAccessToken | null> {
  const bridge = getAndroidBridge();
  const win = getBridgeWindow();
  if (!email || !win || !bridge?.requestGoogleAccessToken) return Promise.resolve(null);
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return Promise.resolve(null);
  if (inFlight?.email === email) return inFlight.result;
  if (!options?.retryNow && refused.email === email && Date.now() < refused.untilMs) return Promise.resolve(null);

  const id = `gt_${Date.now().toString(36)}_${++seq}`;
  const result = new Promise<string>((resolve) => {
    const timer = setTimeout(() => resolve(''), TIMEOUT_MS);
    win.__onNativeGoogleToken = (json: string) => {
      try {
        const reply = JSON.parse(json) as { id?: unknown; token?: unknown };
        if (reply.id !== id) return;
        clearTimeout(timer);
        resolve(typeof reply.token === 'string' ? reply.token : '');
      } catch { /* the timeout answers */ }
    };
    try { bridge.requestGoogleAccessToken!(id, email); } catch { clearTimeout(timer); resolve(''); }
  }).then((accessToken) => {
    if (inFlight?.result === result) inFlight = null;
    refused = accessToken ? { email: '', untilMs: 0 } : { email, untilMs: Date.now() + RETRY_AFTER_MS };
    return accessToken ? { accessToken, expiresInSec: ASSUMED_LIFETIME_SEC } : null;
  });
  inFlight = { email, result };
  return result;
}
