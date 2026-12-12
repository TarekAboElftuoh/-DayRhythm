import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadHotkeyDraft, normalizeCombo, parseHotkeyStatus, validateHotkeys } from './hotkeyDraft';
import { parseWindowsShieldStatus, readAndroidShieldReport, stageLabel } from './shieldCapability';

afterEach(() => vi.unstubAllGlobals());

const blank = { capture: 'Ctrl+Shift+Space', water: '', focus: '', shieldSnooze: '' };

describe('hotkeys', () => {
  it('normalizes combos and rejects unusable ones', () => {
    expect(normalizeCombo(' shift + control + space ')).toBe('Ctrl+Shift+Space');
    expect(normalizeCombo('alt+f9')).toBe('Alt+F9');
    for (const bad of ['Space', 'Shift+A', 'Win+Alt+K', 'Ctrl+Shift', 'Ctrl+??']) expect(normalizeCombo(bad)).toBeNull();
  });

  it('defaults capture, omits empty slots and flags duplicates', () => {
    vi.stubGlobal('localStorage', { getItem: () => null });
    expect(loadHotkeyDraft()).toEqual(blank);
    expect(validateHotkeys(blank).config).toEqual({ capture: 'Ctrl+Shift+Space' });
    const dup = validateHotkeys({ ...blank, water: 'shift+ctrl+space' });
    expect(dup.config).toBeNull();
    expect(dup.errors.water).toBeTruthy();
    expect(validateHotkeys({ ...blank, capture: ' ' }).errors.capture).toBeTruthy();
  });

  it('reads Windows conflict reports from objects or strings', () => {
    const event = { type: 'hotkey-status', updatedAtMs: 1, entries: [{ slot: 'capture', combo: 'Ctrl+Shift+Space', status: 'already_in_use', holder: 'X' }, { slot: 'nope' }] };
    expect(parseHotkeyStatus(JSON.stringify(event))).toEqual([event.entries[0]]);
    expect(parseHotkeyStatus(event)).toHaveLength(1);
    expect(parseHotkeyStatus('garbage')).toBeNull();
  });
});

describe('shield capability', () => {
  it('reports only what the host actually sends', () => {
    expect(readAndroidShieldReport(undefined)).toBeNull();
    expect(readAndroidShieldReport({ getScreenShieldStatus: () => '{"activeStage":2}' })).toEqual({ capability: null, activeStage: 2 });
    expect(parseWindowsShieldStatus({ type: 'screenShieldStatus', hdrBypassed: true, brightnessMethod: 'software', activeStage: 1 })?.hdrBypassed).toBe(true);
    expect(parseWindowsShieldStatus({ type: 'other' })).toBeNull();
    expect([stageLabel(0), stageLabel(3), stageLabel(null)]).toEqual(['غير نشط', 'المرحلة 3', 'غير متاح']);
  });
});
