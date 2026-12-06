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

export function noteHydrated(hydrated: boolean): void {
  state.hydrated = hydrated;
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
