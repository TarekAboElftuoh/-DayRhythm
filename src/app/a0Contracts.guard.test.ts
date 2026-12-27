import { describe, expect, it } from 'vitest';
import { DEFAULT_DEVICE_SETTINGS } from '../firebase/typesAndDefaults';
import { sanitizeDeviceSettings, sanitizeLifeProfile } from '../firebase/profileSanitizers';
import {
  WIN_PREFS_EVENT,
  type WindowsCapsuleFocusFields,
  type WindowsSetWinPrefMessage,
  type WindowsWinPrefsDetail,
} from '../services/nativeBridgeTypes';

describe('A0 shared contracts & Alert Slider defaults', () => {
  it('exposes frozen Windows prefs & capsule shimmer contracts', () => {
    const msg: WindowsSetWinPrefMessage = { type: 'set-win-pref', key: 'capsuleShimmer', enabled: true };
    const detail: WindowsWinPrefsDetail = { autoLaunch: true, capsuleVisible: true, capsuleShimmer: false, secondaryAlerts: true };
    const capsule: WindowsCapsuleFocusFields = { type: 'capsule-state', focusSession: null, shimmerEnabled: true };
    expect([WIN_PREFS_EVENT, msg.type, msg.key, detail.capsuleShimmer, capsule.shimmerEnabled]).toEqual([
      'dayrhythm:win-prefs',
      'set-win-pref',
      'capsuleShimmer',
      false,
      true,
    ]);
  });

  it('defaults alertSliderLinked to true while preserving per-family vibrate config', () => {
    expect(DEFAULT_DEVICE_SETTINGS.alertSliderLinked).toBe(true);
    expect(sanitizeDeviceSettings(undefined).alertSliderLinked).toBe(true);
    expect(sanitizeDeviceSettings({ alertSliderLinked: false }).alertSliderLinked).toBe(false);
    expect(sanitizeLifeProfile({ vibrateSoundFamilies: ['fajr', 'wake'] }).vibrateSoundFamilies).toEqual(['fajr', 'wake']);
  });
});
