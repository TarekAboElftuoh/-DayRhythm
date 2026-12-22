import { collection, deleteDoc, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../../firebase/core';
import { isAiAccount, type AiAccountScope } from './accountScope';

export const userDoc = (account: AiAccountScope) => doc(db, 'users', account.uid);
export const memoryCollection = (account: AiAccountScope, name: string) => collection(userDoc(account), name);

export function watchRows<T>(
  account: AiAccountScope,
  name: string,
  parse: (id: string, data: Record<string, unknown>) => T | null,
  receive: (items: T[]) => void,
): () => void {
  return onSnapshot(memoryCollection(account, name), (snapshot) => {
    if (!isAiAccount(account)) return;
    receive(snapshot.docs.flatMap((row) => {
      const item = parse(row.id, row.data());
      return item === null ? [] : [item];
    }));
  }, () => undefined);
}

export function writeRow(account: AiAccountScope, name: string, id: string, value: Record<string, unknown>): void {
  if (account.uid && isAiAccount(account)) {
    void setDoc(doc(memoryCollection(account, name), id), JSON.parse(JSON.stringify(value))).catch(() => undefined);
  }
}

export function deleteRow(account: AiAccountScope, name: string, id: string): void {
  if (account.uid && isAiAccount(account)) {
    void deleteDoc(doc(memoryCollection(account, name), id)).catch(() => undefined);
  }
}

export async function memoryRowId(norm: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(norm));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}
