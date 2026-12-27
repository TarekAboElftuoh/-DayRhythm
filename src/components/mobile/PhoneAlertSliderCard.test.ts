import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_DEVICE_SETTINGS } from '../../firebase/typesAndDefaults';
import { sanitizeDeviceSettings } from '../../firebase/profileSanitizers';
import { VIBRATE_FAMILY_CHIPS } from '../../app/vibrateSoundFamilies';
import { PhoneAlertSliderCard } from './PhoneAlertSliderCard';

describe('PhoneAlertSliderCard & alertSliderEnabled migration (Track A2 / Item 6)', () => {
  it('defaults alertSliderEnabled to true and migrates legacy alertSliderLinked:false cleanly', () => {
    expect(DEFAULT_DEVICE_SETTINGS.alertSliderEnabled).toBe(true);
    const migrated = sanitizeDeviceSettings({ alertSliderLinked: false });
    expect(migrated.alertSliderEnabled).toBe(true);
    expect(migrated.alertSliderLinked).toBe(false);
    expect(sanitizeDeviceSettings({ alertSliderEnabled: false }).alertSliderEnabled).toBe(false);
  });

  it('renders switch ON and exposes ALL per-family vibrate chips when alertSliderEnabled is on', () => {
    const html = renderToStaticMarkup(
      createElement(PhoneAlertSliderCard, {
        deviceSettings: { ...DEFAULT_DEVICE_SETTINGS, alertSliderEnabled: true },
        onUpdateDeviceSettings: vi.fn(),
        vibrateSoundFamilies: ['fajr', 'medication'],
        onChangeVibrateFamilies: vi.fn(),
      }),
    );
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('اهتزاز: التنبيهات تهتز فقط');
    expect(html).toContain('role="group"');
    for (const chip of VIBRATE_FAMILY_CHIPS) {
      expect(html).toContain(chip.labelAr);
    }
    expect(html).toContain('يرن بالصوت: 2');
  });

  it('hides per-family vibrate chips cleanly and shows off hint when alertSliderEnabled is false', () => {
    const html = renderToStaticMarkup(
      createElement(PhoneAlertSliderCard, {
        deviceSettings: { ...DEFAULT_DEVICE_SETTINGS, alertSliderEnabled: false },
        onUpdateDeviceSettings: vi.fn(),
        vibrateSoundFamilies: ['fajr'],
        onChangeVibrateFamilies: vi.fn(),
      }),
    );
    expect(html).toContain('aria-checked="false"');
    expect(html).toContain('التطبيق يتجاهل الزر تماماً');
    expect(html).not.toContain('role="group"');
    expect(html).not.toContain('تخصيص التنبيهات في وضع الاهتزاز');
  });
});
