import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react', async (orig) => ({
  ...(await orig<typeof import('react')>()),
  useRef: (v: unknown) => ({ current: v }),
  useEffect: (fn: () => void) => void fn(),
}));

import { useAndroidQuickActionsEffect, type UseAndroidQuickActionsEffectParams } from './useAndroidQuickActionsEffect';
import { isOccurrenceDismissed } from './alarmOccurrenceGuard';
import { getDateIsoInTimeZone } from '../engines/prayerEngine';

beforeEach(() => {
  const mem = new Map<string, string>();
  const ls = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  };
  const target = new EventTarget();
  vi.stubGlobal('window', Object.assign(target, { localStorage: ls, setTimeout, clearTimeout }));
  vi.stubGlobal('document', new EventTarget());
  vi.stubGlobal('localStorage', ls);
});

describe('Android native_dismiss "close" branch', () => {
  it('saves the dismissed key even though the card is only closed', () => {
    const key = `med_m_${getDateIsoInTimeZone('Africa/Cairo')}_480`;
    const noop = vi.fn();
    const params = {
      activeTimeZone: 'Africa/Cairo', persistentAlertRef: { current: { occurrenceKey: key } },
      handleAcknowledgeAudioAlert: vi.fn(), setActiveAudioAlert: noop, setPersistentAlert: noop,
      setAlarmRinging: noop, setSmartChargeAudioActive: noop,
    } as unknown as UseAndroidQuickActionsEffectParams;
    useAndroidQuickActionsEffect(params);
    window.dispatchEvent(new CustomEvent('dayrhythm:alert-dismissed', {
      detail: { remote: true, action: 'native_dismiss', occurrenceKey: key },
    }));
    expect(params.handleAcknowledgeAudioAlert).not.toHaveBeenCalled();
    expect(isOccurrenceDismissed(key)).toBe(true);
  });
});

it.each([undefined, 'win_dismiss', 'native_dismiss'])('skips the matching medication on Stop (%s)', (action) => {
  const dateIso = getDateIsoInTimeZone('Africa/Cairo');
  const occurrenceKey = `med_m_${dateIso}_480__followup`;
  const alert = { id: 'med-alert', medicationId: 'm', medicationDoseTime24: '08:00', occurrenceKey };
  const handleToggleMedication = vi.fn();
  const params = {
    activeTimeZone: 'Africa/Cairo', persistentAlertRef: { current: alert }, handleToggleMedication,
    handleAcknowledgeAudioAlert: vi.fn((opts) => opts?.completeLocal?.()), setActiveAudioAlert: vi.fn(),
    setPersistentAlert: vi.fn(), setAlarmRinging: vi.fn(), setSmartChargeAudioActive: vi.fn(),
  } as unknown as UseAndroidQuickActionsEffectParams;
  useAndroidQuickActionsEffect(params);
  window.dispatchEvent(new CustomEvent('dayrhythm:alert-dismissed', {
    detail: { remote: Boolean(action), action, occurrenceKey: 'other_alarm' },
  }));
  expect(handleToggleMedication).not.toHaveBeenCalled();
  window.dispatchEvent(new CustomEvent('dayrhythm:alert-dismissed', {
    detail: { remote: Boolean(action), action, occurrenceKey },
  }));
  expect(handleToggleMedication).toHaveBeenCalledExactlyOnceWith('m', '08:00', { action: 'skip', dateIso, occurrenceKey });
});
