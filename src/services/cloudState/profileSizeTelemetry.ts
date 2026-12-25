/** Warn well before Firestore's 1 MiB document limit. */
export const PROFILE_WARN_BYTES = 650 * 1024;

/**
 * Console-only size check for a settings/profile write. Writes are merges, so this is the size of what is
 * being sent, not of the whole stored document. It never logs content and never blocks the write.
 */
export function reportProfilePayloadSize(payload: object): number | null {
  try {
    const payloadBytes = new TextEncoder().encode(JSON.stringify(payload)).length;
    if (payloadBytes > PROFILE_WARN_BYTES) {
      console.warn(`[CloudSync] settings/profile payload is ${payloadBytes} bytes; Firestore limit is 1048576`);
    }
    return payloadBytes;
  } catch {
    return null;
  }
}
