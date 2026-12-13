/** The one pending "undo" that is not backed by app state (habit deletion). */
export interface UndoOffer {
  id: string;
  label: string;
  emoji?: string;
  onUndo: () => void;
}

let current: UndoOffer | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

export function offerUndo(offer: UndoOffer): void {
  current = offer;
  emit();
}

export function clearUndoOffer(): void {
  if (!current) return;
  current = null;
  emit();
}

export const readUndoOffer = (): UndoOffer | null => current;

export function subscribeUndoOffer(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
