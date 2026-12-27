import type { CreativeCadence } from '../types/dayrhythm';

// Shared, dependency-free helpers used by the Firestore sanitizers.
// Behaviour here is byte-for-byte the same as the copies these replaced.

export const DATE_KEY_RE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
export const TIME_24_RE = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export const VALID_CADENCES: readonly CreativeCadence[] = ['daily', 'weekly', 'monthly'];

/** Strips unsafe characters from an id; falls back to a time-based id with `prefix`. */
export function sanitizeIdToken(rawId: string, prefix: string, maxLen = 60): string {
  const clean = rawId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, maxLen);
  if (clean.length >= 1) return clean;
  return `${prefix}_${Date.now().toString(36)}`;
}
