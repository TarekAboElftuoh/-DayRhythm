/** Pure rules for pull-to-refresh (Today tab). DOM reading is injected so these stay testable. */
export const PULL_SLOP_PX = 12;
export const PULL_RATIO = 1.5;
export const PULL_TRIGGER_PX = 72;
export const PULL_COOLDOWN_MS = 10_000;
export const RESUME_GUARD_MS = 5_000;

/** Anything that means "a dialog is open", including vaul drawers. */
export const OPEN_DIALOG_SELECTOR = '[aria-modal="true"],[role="dialog"],[role="alertdialog"],[data-vaul-drawer]';

export interface PullStart {
  isTodayTab: boolean;
  scrollTop: number;
  touches: number;
  dialogOpen: boolean;
  blockedTarget: boolean;
}

export function canStartPull(s: PullStart): boolean {
  return s.isTodayTab && s.scrollTop <= 0 && s.touches === 1 && !s.dialogOpen && !s.blockedTarget;
}

export type PullPhase = 'pending' | 'pulling' | 'cancel';

/** Decides, from the first movement, whether this touch is a pull. */
export function classifyPull(dx: number, dy: number): PullPhase {
  if (dy <= -PULL_SLOP_PX) return 'cancel';
  if (dy >= PULL_SLOP_PX) return dy >= Math.abs(dx) * PULL_RATIO ? 'pulling' : 'cancel';
  return Math.abs(dx) > PULL_SLOP_PX ? 'cancel' : 'pending';
}

export function shouldRefresh(dy: number, nowMs: number, lastRefreshMs: number): boolean {
  return dy >= PULL_TRIGGER_PX && nowMs - lastRefreshMs >= PULL_COOLDOWN_MS;
}

/** Returning to the app fires both `focus` and `visibilitychange`: refresh once. */
export function shouldResumeRefresh(nowMs: number, lastRefreshMs: number): boolean {
  return nowMs - lastRefreshMs >= RESUME_GUARD_MS;
}

export interface PullNode {
  tagName: string;
  parentElement: PullNode | null;
  scrollTop: number;
  getAttribute(name: string): string | null;
}

export interface PullNodeStyle {
  touchAction: string;
  position: string;
}

const TEXT_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);
const PASSIVE_TOUCH_ACTIONS = new Set(['', 'auto', 'manipulation']);

/** True when the touch began in a text field, slider, dial, drag item, overlay or scrolled list. */
export function isBlockedPullTarget<N extends PullNode>(
  start: N | null,
  styleOf: (node: N) => PullNodeStyle
): boolean {
  for (let node = start; node && node.tagName !== 'BODY' && node.tagName !== 'HTML'; node = node.parentElement as N | null) {
    if (TEXT_TAGS.has(node.tagName)) return true;
    const editable = node.getAttribute('contenteditable');
    if (editable !== null && editable !== 'false') return true;
    if (node.getAttribute('role') === 'slider' || node.getAttribute('draggable') === 'true') return true;
    if (node.scrollTop > 0) return true;
    const style = styleOf(node);
    if (style.position === 'fixed' || !PASSIVE_TOUCH_ACTIONS.has(style.touchAction)) return true;
  }
  return false;
}
