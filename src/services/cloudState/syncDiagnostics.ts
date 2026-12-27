/** Lightweight in-memory snapshot of account hydration health (copied from Settings for support). */
interface SnapState { fromCache: boolean; hasPendingWrites: boolean }

const state = {
  uid: '',
  anonymous: false,
  hydrated: false,
  failedReads: 0,
  lastError: '',
  docs: {} as Record<string, SnapState>,
};

export function noteAccount(uid: string, anonymous: boolean): void {
  state.uid = uid;
  state.anonymous = anonymous;
}

export function noteSnapshots(docs: Record<string, SnapState>): void {
  state.docs = docs;
}

export function noteReadFailure(error: unknown, failures: number): void {
  state.failedReads = failures;
  state.lastError = error instanceof Error ? error.message : String(error);
}

const hydrationListeners = new Set<() => void>();

/** Runs once the cloud profile is applied (immediately when it already is). Returns the unsubscribe. */
export function onCloudHydrated(listener: () => void): () => void {
  if (state.hydrated) listener();
  hydrationListeners.add(listener);
  return () => { hydrationListeners.delete(listener); };
}

export function noteHydrated(hydrated: boolean): void {
  state.hydrated = hydrated;
  if (hydrated) hydrationListeners.forEach((l) => l());
  if (hydrated) { state.failedReads = 0; state.lastError = ''; }
}

export function getSyncDiagnostics(extra: { networkResetRunning: boolean }): string {
  return JSON.stringify({
    ...state,
    onLine: typeof navigator === 'undefined' ? null : navigator.onLine,
    networkResetRunning: extra.networkResetRunning,
    at: new Date().toISOString(),
  }, null, 2);
}
