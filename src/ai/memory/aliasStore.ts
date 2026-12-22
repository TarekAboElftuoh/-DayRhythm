import { getAiAccount, isAiAccount, type AiAccountScope } from './accountScope';
import { deleteRow, memoryRowId, watchRows, writeRow } from './scopedFirestore';
import { normalizePhrase } from '../egyptian/normalize';

export interface LearnedCommand {
  tool: string;
  args: Record<string, unknown>;
}

export interface UserAlias extends LearnedCommand {
  id: string;
  phrase: string;
  norm: string;
  source: 'confirmed' | 'user';
  uses: number;
  createdAt: number;
  updatedAtMs: number;
}

const COLLECTION = 'user_aliases';
let rows: UserAlias[] = [];
const subscribers = new Set<() => void>();
const emit = () => subscribers.forEach((subscriber) => subscriber());

export function subscribeAliasRows(subscriber: () => void): () => void {
  subscribers.add(subscriber);
  return () => { subscribers.delete(subscriber); };
}

export const getAliases = (): readonly UserAlias[] => rows;
const fixedDate = /\b\d{4}-\d{2}-\d{2}\b/;

export function canSaveAlias(phrase: string, command: LearnedCommand): boolean {
  return Boolean(normalizePhrase(phrase)) && phrase.length <= 96 && !fixedDate.test(JSON.stringify(command.args))
    && !fixedDate.test(phrase);
}

function parseAlias(id: string, data: Record<string, unknown>): UserAlias | null {
  const { phrase, tool, args, uses, createdAt, updatedAtMs, source } = data;
  if (typeof phrase !== 'string' || typeof tool !== 'string' || !args || typeof args !== 'object' || Array.isArray(args)
    || typeof uses !== 'number' || typeof createdAt !== 'number' || typeof updatedAtMs !== 'number') return null;
  const command = { tool, args: args as Record<string, unknown> };
  if (!canSaveAlias(phrase, command)) return null;
  return { id, phrase, norm: normalizePhrase(phrase), ...command, uses, createdAt, updatedAtMs,
    source: source === 'user' ? 'user' : 'confirmed' };
}

export function subscribeAliases(account: AiAccountScope): () => void {
  const stop = watchRows(account, COLLECTION, parseAlias, (items) => {
    rows = items.sort((a, b) => b.updatedAtMs - a.updatedAtMs || a.id.localeCompare(b.id)).slice(0, 200);
    emit();
  });
  return () => { stop(); rows = []; emit(); };
}

export async function saveAlias(phrase: string, command: LearnedCommand, source: UserAlias['source'] = 'confirmed') {
  const account = getAiAccount();
  if (!account.uid || !canSaveAlias(phrase, command)) return false;
  const norm = normalizePhrase(phrase);
  const id = await memoryRowId(norm);
  if (!isAiAccount(account)) return false;
  const prior = rows.find((row) => row.id === id);
  const now = Date.now();
  const row = { norm, phrase: phrase.trim(), ...command, source, uses: prior?.uses ?? 0,
    createdAt: prior?.createdAt ?? now, updatedAtMs: now };
  for (const obsolete of rows.filter((item) => item.id !== id).slice(199)) deleteRow(account, COLLECTION, obsolete.id);
  writeRow(account, COLLECTION, id, row);
  return true;
}

export function markAliasUsed(id: string): void {
  const row = rows.find((item) => item.id === id);
  if (row) {
    const { id: key, ...data } = row;
    writeRow(getAiAccount(), COLLECTION, key, { ...data, uses: data.uses + 1, updatedAtMs: Date.now() });
  }
}

export function deleteAlias(id: string): void {
  if (rows.some((row) => row.id === id)) deleteRow(getAiAccount(), COLLECTION, id);
}
