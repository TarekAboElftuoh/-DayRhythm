import type { SpircClusterHandle } from './cluster';
import type { SpircEntityName } from './codec';

/** Module-level handle so edit handlers can sendEntity without threading spircClusterRef through hooks. */
let activeHandle: SpircClusterHandle | null = null;

export function setActiveSpircHandle(handle: SpircClusterHandle | null): void {
  activeHandle = handle;
}

let hydrated = false;

/** The cloud loader closes the gate while it loads: a default state must never reach Spirc first. */
export function setSpircHydrated(value: boolean): void {
  hydrated = value;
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
