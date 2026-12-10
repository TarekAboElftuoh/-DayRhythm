/**
 * One `dayrhythm:back-press` listener for the whole app (Android predictive back).
 * Highest priority wins, then newest first. MainActivity reads `defaultPrevented` right after
 * dispatch: an empty stack leaves it false, so the app goes to the background.
 */
export type BackPriority = 'modal' | 'sheet' | 'tab';

interface BackEntry {
  priority: BackPriority;
  handler: () => void;
}

const RANK: Record<BackPriority, number> = { tab: 0, sheet: 1, modal: 2 };
const stack: BackEntry[] = [];
let listening = false;

function onBackPress(e: Event): void {
  let top: BackEntry | undefined;
  for (const entry of stack) {
    if (!top || RANK[entry.priority] >= RANK[top.priority]) top = entry;
  }
  if (!top) return;
  e.preventDefault();
  top.handler();
}

/** Returns the cleanup. A handler that must not close right now (saving) simply does nothing. */
export function registerBackPress(handler: () => void, priority: BackPriority = 'modal'): () => void {
  if (!listening && typeof window !== 'undefined') {
    window.addEventListener('dayrhythm:back-press', onBackPress);
    listening = true;
  }
  const entry: BackEntry = { priority, handler };
  stack.push(entry);
  return () => {
    const index = stack.indexOf(entry);
    if (index >= 0) stack.splice(index, 1);
  };
}
