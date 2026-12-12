/** Pure hotkey rules plus the device-local store (hotkeys belong to one PC, not the profile). */
import {
  DEFAULT_CAPTURE_HOTKEY,
  type HotkeySlot, type WindowsHotkeyConfig, type WindowsHotkeyStatusEntry,
} from '../../types/rhythm/waveTwo';

export const HOTKEYS_STORAGE_KEY = 'dr.windowsHotkeys.v1';
export const HOTKEY_SLOTS: ReadonlyArray<{ slot: HotkeySlot; label: string }> = [
  { slot: 'capture', label: 'التقاط سريع' },
  { slot: 'water', label: 'إضافة ماء' },
  { slot: 'focus', label: 'التركيز' },
  { slot: 'shieldSnooze', label: 'تأجيل درع الشاشة' },
];

export type HotkeyDraft = Record<HotkeySlot, string>;
export type HotkeyErrors = Partial<Record<HotkeySlot, string>>;

const MODIFIERS: ReadonlyArray<[string, readonly string[]]> = [
  ['Ctrl', ['ctrl', 'control']], ['Alt', ['alt']], ['Shift', ['shift']],
];

/** "shift + control+space" → "Ctrl+Shift+Space"; null when unusable (Windows-key combos included). */
export function normalizeCombo(raw: string): string | null {
  const parts = raw.split('+').map((s) => s.trim().toLowerCase()).filter(Boolean);
  const key = parts.pop();
  if (!key || parts.length === 0) return null;
  const mods = MODIFIERS.filter(([, names]) => parts.some((p) => names.includes(p))).map(([m]) => m);
  if (parts.some((p) => !MODIFIERS.some(([, names]) => names.includes(p)))) return null;
  if (mods.length === 1 && mods[0] === 'Shift') return null;
  const named = key === 'space' ? 'Space' : /^([a-z0-9]|f([1-9]|1\d|2[0-4]))$/.test(key) ? key.toUpperCase() : null;
  return named ? [...mods, named].join('+') : null;
}

export function validateHotkeys(draft: HotkeyDraft): { config: WindowsHotkeyConfig | null; errors: HotkeyErrors } {
  const errors: HotkeyErrors = {};
  const combos: Partial<Record<HotkeySlot, string>> = {};
  for (const { slot } of HOTKEY_SLOTS) {
    const raw = draft[slot].trim();
    if (!raw) {
      if (slot === 'capture') errors.capture = 'اختصار الالتقاط مطلوب';
      continue;
    }
    const combo = normalizeCombo(raw);
    if (!combo) errors[slot] = 'صيغة غير صالحة. مثال: Ctrl+Shift+Space';
    else if (Object.values(combos).includes(combo)) errors[slot] = 'الاختصار مكرر في خانة أخرى';
    else combos[slot] = combo;
  }
  const { capture, ...optional } = combos;
  const config = Object.keys(errors).length === 0 && capture ? { capture, ...optional } : null;
  return { config, errors };
}

export function loadHotkeyDraft(): HotkeyDraft {
  const draft: HotkeyDraft = { capture: DEFAULT_CAPTURE_HOTKEY, water: '', focus: '', shieldSnooze: '' };
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(HOTKEYS_STORAGE_KEY) ?? 'null');
    if (raw && typeof raw === 'object') {
      for (const { slot } of HOTKEY_SLOTS) {
        const v: unknown = Reflect.get(raw, slot);
        if (typeof v === 'string') draft[slot] = v;
      }
    }
  } catch {
    // unreadable store: defaults
  }
  return draft;
}

/** Call from the apply button only. */
export function saveHotkeys(config: WindowsHotkeyConfig): void {
  try {
    localStorage.setItem(HOTKEYS_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // storage full or blocked
  }
}

/** WebView2 hands host messages over as an object (PostWebMessageAsJson) or a JSON string. */
export function parseHostMessage(data: unknown): object | null {
  try {
    const value: unknown = typeof data === 'string' ? JSON.parse(data) : data;
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

export function parseHotkeyStatus(data: unknown): WindowsHotkeyStatusEntry[] | null {
  const msg = parseHostMessage(data);
  if (!msg || Reflect.get(msg, 'type') !== 'hotkey-status') return null;
  const entries: unknown = Reflect.get(msg, 'entries');
  if (!Array.isArray(entries)) return null;
  return entries.flatMap((e: unknown): WindowsHotkeyStatusEntry[] => {
    if (!e || typeof e !== 'object') return [];
    const slot = HOTKEY_SLOTS.find((s) => s.slot === Reflect.get(e, 'slot'))?.slot;
    const combo: unknown = Reflect.get(e, 'combo');
    const status: unknown = Reflect.get(e, 'status');
    const holder: unknown = Reflect.get(e, 'holder');
    if (!slot || typeof combo !== 'string') return [];
    if (status !== 'registered' && status !== 'already_in_use' && status !== 'unassigned') return [];
    return [{ slot, combo, status, ...(typeof holder === 'string' && holder ? { holder } : {}) }];
  });
}
