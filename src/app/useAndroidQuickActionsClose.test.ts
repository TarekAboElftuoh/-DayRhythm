import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react', async (orig) => ({
  ...(await orig<typeof import('react')>()),
  useRef: (v: unknown) => ({ current: v }),
  useEffect: (fn: () => void) => void fn(),
}));

import { useAndroidQuickActionsEffect, type UseAndroidQuickActionsEffectParams } from './useAndroidQuickActionsEffect';
import { isOccurrenceDismissed } from './alarmOccurrenceGuard';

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
    const key = 'med_m_2026-12-15_480';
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
