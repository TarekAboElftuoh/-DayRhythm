/**
 * Memory suggestions the user refused («لأ»). Stored in ai_memory WITHOUT a `text` field,
 * so no reader (this or an older app build) can mistake a refusal for a memory.
 */
import { doc, setDoc } from 'firebase/firestore';
import { normalizePhrase } from '../egyptian/normalize';
import { getAiAccount } from './accountScope';
import { memoryCollection } from './scopedFirestore';

let remote: string[] = [];
let local: Array<{ uid: string; text: string }> = [];

const hash = (value: string) => {
  let h = 2166136261;
  for (let i = 0; i < value.length; i += 1) h = Math.imul(h ^ value.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
};

export function receiveDismissedRows(rows: Array<Record<string, unknown>>): void {
  remote = rows.flatMap((row) =>
    row.status === 'dismissed' && typeof row.dismissedText === 'string' ? [row.dismissedText] : []);
}

export function getDismissedSuggestions(): string[] {
  const { uid } = getAiAccount();
  return [...new Set([...local.filter((row) => row.uid === uid).map((row) => row.text), ...remote])];
}

export function clearDismissedSuggestions(): void {
  remote = [];
  local = [];
}

export function dismissSuggestion(text: string): void {
  const account = getAiAccount();
  const clipped = text.trim().slice(0, 160);
  if (!clipped || getDismissedSuggestions().includes(clipped)) return;
  local = [{ uid: account.uid, text: clipped }, ...local].slice(0, 20);
  if (!account.uid) return;
  const id = `dismissed_${hash(normalizePhrase(clipped))}`;
  void setDoc(doc(memoryCollection(account, 'ai_memory'), id), {
    status: 'dismissed', dismissedText: clipped, updatedAtMs: Date.now(),
  }).catch(() => undefined);
}
