import { doc, onSnapshot } from 'firebase/firestore';
import { getAiAccount, isAiAccount, type AiAccountScope } from './accountScope';
import { deleteRow, memoryRowId, memoryCollection, watchRows, writeRow } from './scopedFirestore';
import { normalizePhrase } from '../egyptian/normalize';

export interface LearnedCommand {
  tool: string;
  args: Record<string, unknown>;
}

type StyleTone = 'masri_short' | 'masri_warm' | 'fusha_short';
type StyleKind = 'edit' | 'correction';
interface StyleExample extends LearnedCommand {
  id: string;
  in: string;
  norm: string;
  kind: StyleKind;
  updatedAtMs: number;
}

let examples: StyleExample[] = [];
let tone: StyleTone | undefined;
const COLLECTION = 'style_examples';
const subscribers = new Set<() => void>();
const emit = () => subscribers.forEach((subscriber) => subscriber());

export function subscribeStyleExamples(subscriber: () => void): () => void {
  subscribers.add(subscriber);
  return () => { subscribers.delete(subscriber); };
}
const isTone = (value: unknown): value is StyleTone => value === 'masri_short' || value === 'masri_warm' || value === 'fusha_short';

const parseExample = (id: string, data: Record<string, unknown>): StyleExample | null => {
  const { in: input, tool, args, kind, updatedAtMs } = data;
  if (typeof input !== 'string' || typeof tool !== 'string' || !args || typeof args !== 'object' || Array.isArray(args)
      || (kind !== 'edit' && kind !== 'correction') || typeof updatedAtMs !== 'number') return null;
  return { id, in: input.slice(0, 280), norm: normalizePhrase(input), tool, args: args as Record<string, unknown>, kind, updatedAtMs };
};

export function subscribeStyle(account: AiAccountScope): () => void {
  const stopExamples = watchRows(account, COLLECTION, parseExample, (rows) => {
    examples = rows.sort((a, b) => b.updatedAtMs - a.updatedAtMs || a.id.localeCompare(b.id)).slice(0, 30);
    emit();
  });
  const stopTone = onSnapshot(doc(memoryCollection(account, 'ai_state'), 'style_profile'), (snap) => {
    if (!isAiAccount(account)) return;
    const value: unknown = snap.data()?.tone;
    tone = isTone(value) ? value : undefined;
  }, () => undefined);
  return () => { stopExamples(); stopTone(); examples = []; tone = undefined; emit(); };
}

export const LEARNED_EXAMPLES_CHAR_BUDGET = 600;
export const getStyleExamples = (): readonly StyleExample[] => examples;
export const getStyleTone = () => tone;

/** Formats recent learned examples into a dedicated ~600-char block without cutting mid-entry. */
export function formatLearnedExamplesBlock(maxChars = LEARNED_EXAMPLES_CHAR_BUDGET): string {
  if (examples.length === 0 || maxChars <= 0) return '';
  const lines: string[] = [];
  let used = 0;
  for (const ex of examples) {
    const argsJson = JSON.stringify(ex.args);
    const line =
      argsJson.length <= 160
        ? `- «${ex.in.slice(0, 120)}» -> ${ex.tool} ${argsJson}`
        : `- «${ex.in.slice(0, 120)}» -> ${ex.tool}`;
    const sep = lines.length > 0 ? 1 : 0;
    if (lines.length > 0 && used + sep + line.length > maxChars) break;
    if (lines.length === 0 && line.length > maxChars) {
      lines.push(line.slice(0, maxChars));
      break;
    }
    lines.push(line);
    used += sep + line.length;
  }
  return lines.join('\n');
}

export function setStyleTone(value: StyleTone): void {
  writeRow(getAiAccount(), 'ai_state', 'style_profile', { tone: value, updatedAtMs: Date.now() });
}

export async function saveStyleExample(input: string, command: LearnedCommand, kind: StyleKind) {
  const account = getAiAccount();
  const clipped = input.trim().slice(0, 280);
  const norm = normalizePhrase(clipped);
  if (!account.uid || !norm) return false;
  const id = await memoryRowId(`${kind}:${norm}`);
  if (!isAiAccount(account)) return false;
  for (const obsolete of examples.filter((item) => item.id !== id).slice(29)) deleteRow(account, COLLECTION, obsolete.id);
  writeRow(account, COLLECTION, id, { in: clipped, norm, ...command, kind, updatedAtMs: Date.now() });
  return true;
}

export function deleteStyleExample(id: string): void {
  if (examples.some((row) => row.id === id)) deleteRow(getAiAccount(), COLLECTION, id);
}
