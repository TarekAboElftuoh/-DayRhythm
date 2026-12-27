import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(process.cwd(), 'src');
const readSrc = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const SHARED_SETTINGS_FILES = [
  'components/lifeProfile/SettingsLayout.tsx',
  'components/lifeProfile/DayModesSection.tsx',
  'components/lifeProfile/AppearanceCard.tsx',
  'components/lifeProfile/PrayerSettingsSection.tsx',
  'components/lifeProfile/SleepFastingSection.tsx',
  'components/lifeProfile/ScreenShieldSettingsCard.tsx',
  'components/lifeProfile/WaterBodySection.tsx',
  'components/lifeProfile/AlertsSoundSection.tsx',
  'components/lifeProfile/LocationSection.tsx',
  'components/lifeProfile/GeminiMemorySection.tsx',
  'components/lifeProfile/AccountSection.tsx',
] as const;

const FORBIDDEN_IN_SHARED = [
  'VibrateSoundChips',
  'pcGrayscale',
  'pm grant',
  'requestPinAndroidWidget',
  'getAndroidBridge',
  'isAndroidNative',
  'isMobileDevice',
] as const;

describe('Track A2 strict platform settings isolation guard', () => {
  it('keeps Shared Settings free of platform-specific controls and bridges', () => {
    for (const rel of SHARED_SETTINGS_FILES) {
      const src = readSrc(rel);
      for (const token of FORBIDDEN_IN_SHARED) {
        expect(src, `${rel} must not contain ${token}`).not.toContain(token);
      }
    }
  });

  it('prevents cross-imports between PC Mode and Phone tab views', () => {
    const pcView = readSrc('components/OverlaySimulatorView.tsx');
    const phoneView = readSrc('components/MobilePreviewView.tsx');
    expect(pcView).not.toMatch(/from\s+['"][^'"]*mobile\//);
    expect(phoneView).not.toMatch(/from\s+['"][^'"]*overlay\//);
  });

  it('removes dead Aqua Touch UI, stray Windows dock, and fixes ADB package name (F7/F10)', () => {
    const phoneView = readSrc('components/MobilePreviewView.tsx');
    const phoneShield = readSrc('components/mobile/PhoneShieldCard.tsx');
    const floatingPip = readSrc('components/FloatingPiPCapsule.tsx');

    expect(phoneView).not.toContain('aquaTouchMode');
    expect(phoneView).not.toContain('Aqua Touch');
    expect(phoneShield).toContain('adb shell pm grant app.dayrhythm.mobile android.permission.WRITE_SECURE_SETTINGS');
    expect(phoneShield).not.toContain('com.dayrhythm.app');
    expect(floatingPip).not.toContain('NativeWindowsCapsuleTrigger');
    expect(fs.existsSync(path.join(ROOT, 'components/capsule/NativeWindowsCapsuleTrigger.tsx'))).toBe(false);
  });
});
