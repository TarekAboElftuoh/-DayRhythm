/** A setting the app accepts is the setting it keeps and uses. */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { MedicationItem, TaskSoundCategory } from '../../../types/dayrhythm';
import { lowStockMedications } from '../../../ai/insights/dayCheck';
import { sanitizeLifeProfile } from '../../../app/sanitizers';
import type { CapsulePrefs } from '../../../components/FloatingPiPCapsule';
import { AlertsSyncCard } from '../../../components/overlay/AlertsSyncCard';
import { PhoneChargingCard } from '../../../components/mobile/GpsAndHardwareSection';
import { committedProfile } from '../../../components/lifeProfile/draftState';
import { sanitizeRepeatSetting } from '../../../firebase/fieldSanitizers';
import { sanitizeAppSyncSettings } from '../../../firebase/typesAndDefaults';
import { sanitizeMedicationItem } from '../../../firebase/medSanitizers';
import { validateAndNormalizeSettingsPatch } from '../../../utils/settingsPatchValidator';

const profile = sanitizeLifeProfile({});
const patch = (raw: Record<string, unknown>) => validateAndNormalizeSettingsPatch(profile, raw);

describe('assistant settings', () => {
  it('promises only ring repeats that survive saving', () => {
    for (const asked of [1, 2, 4, 5, 10, 'continuous']) {
      const kept = patch({ soundRepeats: { medication: asked } }).appSettingsPatch.soundRepeats?.['medication' as TaskSoundCategory];
      expect(sanitizeRepeatSetting(kept, 2), String(asked)).toBe(kept);
    }
  });

  it('promises only charge limits that survive saving', () => {
    for (const asked of [50, 55, 60, 85, 100]) {
      const kept = patch({ phoneChargeLimitPct: asked }).appSettingsPatch.phoneChargeLimitPct;
      expect(sanitizeAppSyncSettings({ phoneChargeLimitPct: kept })?.phoneChargeLimitPct, String(asked)).toBe(kept);
    }
  });

  it('never renames the city while prayers stay at the old place', () => {
    const known = patch({ currentCityName: 'الإسكندرية' }).profilePatch;
    expect(known.currentCityName).toBe('الإسكندرية');
    expect(Math.abs(known.currentLat! - 31.2)).toBeLessThan(0.3);
    const unknown = patch({ currentCityName: 'مدينة لا وجود لها' });
    expect(unknown.profilePatch.currentCityName).toBeUndefined();
    expect(unknown.errors.length).toBeGreaterThan(0);
    const full = patch({ currentCityName: 'الإسكندرية', currentLat: 31.2, currentLng: 29.92 });
    expect(full.profilePatch).toMatchObject({ currentCityName: 'الإسكندرية', currentLat: 31.2, currentLng: 29.92 });
    expect(full.errors).toEqual([]);
  });
});

describe('phone charging card', () => {
  it('offers only controls that do something', () => {
    const html = renderToStaticMarkup(createElement(PhoneChargingCard, {
      quietMode: 'normal', phoneBattery: null, batteryEtaText: '', phoneChargeLimitPct: 85, onUpdatePhoneChargeLimit: () => {},
      smartChargeAlertEnabled: true, onToggleSmartChargeAlertEnabled: () => {}, onTriggerRing: () => {}, hasShakeUndoActive: false, onTriggerShakeUndo: () => {},
    }));
    expect(html).toContain('حد تنبيه الشحن');
    expect(html).toContain('التنبيه الذكي للشحن');
    expect(html.match(/role="switch"/g)).toHaveLength(1);
  });
});

describe('PC alerts card', () => {
  it('has the second-screen switch and no other', () => {
    const html = renderToStaticMarkup(createElement(AlertsSyncCard, {
      capsulePrefs: {} as CapsulePrefs, updateCapsule: () => {}, secondaryAlerts: true, onToggleSecondaryAlerts: () => {},
      alarmRinging: false, onTriggerRing: () => {}, onDismissTwoWay: () => {},
    }));
    expect(html).toContain('التنبيه على الشاشة الثانية');
    expect(html.match(/role="switch"/g)).toHaveLength(1);
  });
});

describe('settings screen and day check', () => {
  it('saving one field leaves the others as they were', () => {
    const odd = { ...profile, sleepTargetMinutes: 210, suhoorLeadMinutes: 150, cupSizeMl: 50 };
    expect(committedProfile({ ...odd, weightKg: 9999 }, new Set(['weightKg']))).toMatchObject({
      sleepTargetMinutes: 210, suhoorLeadMinutes: 150, cupSizeMl: 50, weightKg: 250,
    });
  });

  it('warns about low stock on the days the user chose', () => {
    const med = (remainingDoses: number, refillAlertDays: number): MedicationItem =>
      sanitizeMedicationItem({ id: 'm', name: 'm', time24: '08:00', times24: ['08:00'], daysOfWeek: [], remainingDoses, refillAlertDays });
    const warned = (m: MedicationItem) => lowStockMedications([m], '2026-01-10').length > 0;
    expect([warned(med(4, 3)), warned(med(3, 3)), warned(med(7, 10)), warned(med(11, 10))]).toEqual([false, true, true, false]);
  });
});
