const STORAGE_KEY = 'dayrhythm_developer_mode';
const TAP_WINDOW_MS = 3_000;
const TAPS_TO_TOGGLE = 7;

const subscribers = new Set<(enabled: boolean) => void>();
let tapCount = 0;
let firstTapAt = 0;

export function isDeveloperMode(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setDeveloperMode(enabled: boolean): void {
  if (enabled === isDeveloperMode()) return;
  try {
    localStorage.setItem(STORAGE_KEY, String(enabled));
  } catch {
    return;
  }
  for (const subscriber of subscribers) subscriber(enabled);
}

export function subscribeDeveloperMode(fn: (enabled: boolean) => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.storageArea === localStorage && (event.key === STORAGE_KEY || event.key === null)) {
      fn(isDeveloperMode());
    }
  };
  subscribers.add(fn);
  window.addEventListener('storage', onStorage);
  return () => {
    subscribers.delete(fn);
    window.removeEventListener('storage', onStorage);
  };
}

export function recordVersionTap(): void {
  const now = performance.now();
  if (tapCount === 0 || now - firstTapAt > TAP_WINDOW_MS) {
    firstTapAt = now;
    tapCount = 0;
  }
  if (++tapCount === TAPS_TO_TOGGLE) {
    tapCount = 0;
    setDeveloperMode(!isDeveloperMode());
  }
}

export function guardDeveloperModeInput(event: KeyboardEvent | MouseEvent): void {
  if (event.type === 'contextmenu') {
    if (!isDeveloperMode()) event.preventDefault();
  } else if ('key' in event && (event.key === 'F12' || event.key === 'Tab') && !isDeveloperMode()) {
    event.preventDefault();
    event.stopPropagation();
  }
}
