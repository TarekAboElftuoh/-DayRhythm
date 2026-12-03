/**
 * Signed-out day tasks must survive sign-in. The flag is set only while auth reports "signed out",
 * so a normal app launch (auth still restoring) never re-uploads a signed-in cache.
 */
const LS_GUEST = 'dr.dayTasksGuest.v1';

export function markGuestDayData(): void {
  try { localStorage.setItem(LS_GUEST, '1'); } catch { /* quota */ }
}

function hasGuestFlag(): boolean {
  try { return localStorage.getItem(LS_GUEST) === '1'; } catch { return false; }
}

/**
 * Tracks the one-time merge for a sign-in. The flag is re-read on each snapshot because switching
 * accounts clears personal storage after auth changes, and that must cancel the merge.
 */
export function takeGuestDayData() {
  let tasks = true;
  let lists = true;
  const clearWhenBothDone = () => {
    if (!tasks && !lists) {
      try { localStorage.removeItem(LS_GUEST); } catch { /* ignore */ }
    }
  };
  return {
    tasksPending: () => tasks && hasGuestFlag(),
    listsPending: () => lists && hasGuestFlag(),
    tasksDone: () => { tasks = false; clearWhenBothDone(); },
    listsDone: () => { lists = false; clearWhenBothDone(); },
  };
}

/** Cloud copy wins for an id both have; tasks only on this device are kept and returned for upload. */
export function mergeDayTasksById<T extends { id: string }>(remote: T[], local: T[]): { merged: T[]; localOnly: T[] } {
  const ids = new Set(remote.map((t) => t.id));
  const localOnly = local.filter((t) => !ids.has(t.id));
  return { merged: [...remote, ...localOnly], localOnly };
}
