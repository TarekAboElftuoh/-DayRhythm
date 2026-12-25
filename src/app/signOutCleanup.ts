/** Sign-out: upload what is still pending, then remove the settings outbox, which holds copies of personal text. */
import { flushAllCloudSettingsSaves } from '../services/cloudState/hydrationAndSettings';
import type { AccountHydration } from './accountHydration';
import { OUTBOX_KEY_PREFIX } from './settingsOutbox';

const MAX_WAIT_MS = 3_000;

/** True when the cloud has every edit of this account. Must run while the account is still signed in. */
export async function uploadBeforeSignOut(session: AccountHydration | null): Promise<boolean> {
  if (!session) return true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<boolean>((resolve) => { timer = setTimeout(() => resolve(false), MAX_WAIT_MS); });
  const saved = await Promise.race([flushAllCloudSettingsSaves().catch(() => false), timeout]);
  clearTimeout(timer);
  return saved && session.ready;
}

/**
 * Removes every outbox on this device. Edits the cloud never received stay, without the copies around them:
 * nothing else has them, and they upload when that account signs in again. Returns true if any stayed.
 */
export function clearSettingsOutboxes(savedUid: string | null): boolean {
  let kept = false;
  try {
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '');
    for (const key of keys.filter((k) => k.startsWith(OUTBOX_KEY_PREFIX))) {
      const edits = key === OUTBOX_KEY_PREFIX + savedUid ? {} : readEdits(key);
      if (Object.values(edits).some((entries) => Object.keys(entries ?? {}).length > 0)) {
        localStorage.setItem(key, JSON.stringify({ known: {}, edits }));
        kept = true;
      } else localStorage.removeItem(key);
    }
  } catch { /* storage unavailable */ }
  return kept;
}

function readEdits(key: string): Record<string, object> {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as { edits?: Record<string, object> } | null)?.edits ?? {};
  } catch { return {}; }
}
