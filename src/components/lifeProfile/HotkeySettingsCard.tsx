import React, { useEffect, useState } from 'react';
import { Keyboard } from 'lucide-react';
import { getWindowsWebView } from '../../services/nativeBridgeTypes';
import {
  DEFAULT_CAPTURE_HOTKEY, type WindowsHotkeySetMessage, type WindowsHotkeyStatusEntry,
} from '../../types/rhythm/waveTwo';
import { SettingsCard, chipClass } from './SettingsCard';
import {
  HOTKEY_SLOTS, loadHotkeyDraft, parseHotkeyStatus, saveHotkeys, validateHotkeys, type HotkeyErrors,
} from './hotkeyDraft';

/** Windows only. Applies on its own button: these are per-PC and not part of the profile draft. */
export const HotkeySettingsCard: React.FC = () => {
  const [draft, setDraft] = useState(loadHotkeyDraft);
  const [errors, setErrors] = useState<HotkeyErrors>({});
  const [entries, setEntries] = useState<WindowsHotkeyStatusEntry[]>([]);
  const [applied, setApplied] = useState(false);
  const bridge = getWindowsWebView();

  useEffect(() => {
    const host = getWindowsWebView();
    const onMessage = (ev: { data: unknown }) => {
      const next = parseHotkeyStatus(ev.data);
      if (next) setEntries(next);
    };
    host?.addEventListener?.('message', onMessage);
    return () => host?.removeEventListener?.('message', onMessage);
  }, []);

  if (!bridge?.postMessage) return null;

  const apply = () => {
    const result = validateHotkeys(draft);
    setErrors(result.errors);
    if (!result.config) return;
    saveHotkeys(result.config);
    setEntries([]);
    const message: WindowsHotkeySetMessage = { type: 'set-hotkeys', hotkeys: result.config };
    bridge.postMessage?.(JSON.stringify(message));
    setApplied(true);
  };

  return (
    <SettingsCard title="اختصارات ويندوز العامة" Icon={Keyboard}>
      <p className="text-zinc-400">مثال: <bdi dir="ltr">{DEFAULT_CAPTURE_HOTKEY}</bdi></p>
      {HOTKEY_SLOTS.map(({ slot, label }) => {
        const entry = entries.find((e) => e.slot === slot);
        const conflict = entry?.status === 'already_in_use' ? entry : null;
        return (
          <div key={slot} className="space-y-1">
            <label className="flex items-center justify-between gap-3">
              <span className="text-zinc-300">{label}</span>
              <input
                type="text"
                dir="ltr"
                spellCheck={false}
                autoComplete="off"
                value={draft[slot]}
                placeholder="غير معيّن"
                aria-invalid={Boolean(errors[slot] || conflict)}
                onChange={(e) => { setDraft((d) => ({ ...d, [slot]: e.target.value })); setApplied(false); }}
                className="w-48 min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-locked)] px-3 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--dr-aqua)]"
              />
            </label>
            {errors[slot] && <p role="alert" className="text-[var(--status-danger)]">{errors[slot]}</p>}
            {conflict && (
              <p role="alert" className="text-[var(--status-danger)]">
                <bdi dir="ltr">{conflict.combo}</bdi> مستخدم في برنامج آخر
                {conflict.holder && <> (<bdi dir="ltr">{conflict.holder}</bdi>)</>}
              </p>
            )}
            {entry?.status === 'registered' && <p className="text-[var(--dr-aqua)]">مسجَّل</p>}
          </div>
        );
      })}
      <button type="button" onClick={apply} className={`${chipClass(true)} w-full !min-h-[44px]`}>
        حفظ الاختصارات وتطبيقها
      </button>
      {applied && entries.length === 0 && (
        <p role="status" className="text-zinc-400">حُفظت على هذا الجهاز. لم يصل رد من ويندوز بعد.</p>
      )}
    </SettingsCard>
  );
};
