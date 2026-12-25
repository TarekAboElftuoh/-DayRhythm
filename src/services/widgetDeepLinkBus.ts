import { getAndroidBridge } from './nativeBridgeTypes';

export type AndroidWidgetKind = 'tasks' | 'habits' | 'timeline' | 'now_prayers' | 'gemini';

export type WidgetDeepLink =
  | { kind: 'add_task' }
  | { kind: 'open_task'; taskId: string }
  | { kind: 'open_habits' }
  | { kind: 'open_schedule' }
  | { kind: 'water' }
  | { kind: 'focus' }
  | { kind: 'next_dose' };

type DeepLinkConsumer = (link: WidgetDeepLink) => boolean | void;
type DeepLinkNavListener = (link: WidgetDeepLink) => void;

let pendingLink: WidgetDeepLink | null = null;
const consumers = new Set<DeepLinkConsumer>();
const navListeners = new Set<DeepLinkNavListener>();

export function parseWidgetDeepLink(raw: string | null | undefined): WidgetDeepLink | null {
  const value = (raw ?? '').trim();
  if (!value) return null;
  if (value === 'add_task') return { kind: 'add_task' };
  if (value === 'open_habits') return { kind: 'open_habits' };
  if (value === 'open_schedule') return { kind: 'open_schedule' };
  if (value === 'water') return { kind: 'water' };
  if (value === 'focus') return { kind: 'focus' };
  if (value === 'next_dose') return { kind: 'next_dose' };
  if (value.startsWith('open_task:') || value.startsWith('open_task_')) {
    const taskId = value.slice('open_task:'.length).trim();
    return taskId ? { kind: 'open_task', taskId } : null;
  }
  return null;
}

export function publishWidgetDeepLink(link: WidgetDeepLink): void {
  pendingLink = link;
  for (const nav of navListeners) nav(link);
  for (const fn of consumers) {
    if (fn(link) === true) {
      pendingLink = null;
      return;
    }
  }
  if (link.kind === 'open_habits' || link.kind === 'focus' || link.kind === 'water') pendingLink = null;
}

export function subscribeWidgetDeepLink(listener: DeepLinkConsumer): () => void {
  consumers.add(listener);
  if (pendingLink) {
    const queued = pendingLink;
    if (listener(queued) === true && pendingLink === queued) pendingLink = null;
  }
  return () => { consumers.delete(listener); };
}

export function onWidgetDeepLinkNav(listener: DeepLinkNavListener): () => void {
  navListeners.add(listener);
  if (pendingLink) listener(pendingLink);
  return () => { navListeners.delete(listener); };
}

export function clearPendingWidgetDeepLink(): void {
  pendingLink = null;
}

export function requestPinAndroidWidget(kind: AndroidWidgetKind | string, taskId?: string): boolean {
  try {
    const bridge = getAndroidBridge();
    if (!bridge || typeof bridge.requestPinWidget !== 'function') return false;
    bridge.requestPinWidget(kind, taskId);
    return true;
  } catch {
    return false;
  }
}
