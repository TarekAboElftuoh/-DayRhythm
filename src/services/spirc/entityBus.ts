import type { SpircClusterHandle } from './cluster';
import type { SpircEntityName } from './codec';

/** Module-level handle so edit handlers can sendEntity without threading spircClusterRef through hooks. */
let activeHandle: SpircClusterHandle | null = null;

export function setActiveSpircHandle(handle: SpircClusterHandle | null): void {
  activeHandle = handle;
}

let hydrated = false;

/** Fired when writes can go out: anything that waited for live sync is sent now. */
export const SPIRC_READY_EVENT = 'dayrhythm:spirc-ready';

/** The cloud loader closes the gate while it loads: a default state must never reach Spirc first. */
export function setSpircHydrated(value: boolean): void {
  hydrated = value;
  if (value && typeof window !== 'undefined') window.dispatchEvent(new Event(SPIRC_READY_EVENT));
}

/** True when `sendEntity` at least queues the write. Its own false can also mean "stored, socket closed". */
export function isSpircReady(): boolean {
  return hydrated && activeHandle !== null;
}

/** Sends one changed entity over Spirc v2 (`obj = null` deletes). No-op without a cluster or before hydration. */
export function sendEntity(name: SpircEntityName, id: string, obj: unknown | null): boolean {
  if (!hydrated) return false;
  return activeHandle?.sendEntity(name, id, obj) ?? false;
}

/** Sends one frame per added/changed/removed item between two lists. */
export function sendEntityDiff<T>(name: SpircEntityName, prev: readonly T[], next: readonly T[], idOf: (item: T) => string): void {
  const before = new Map(prev.map((item) => [idOf(item), JSON.stringify(item)] as const));
  const seen = new Set<string>();
  for (const item of next) {
    const id = idOf(item);
    seen.add(id);
    if (before.get(id) !== JSON.stringify(item)) sendEntity(name, id, item);
  }
  for (const id of before.keys()) if (!seen.has(id)) sendEntity(name, id, null);
}
