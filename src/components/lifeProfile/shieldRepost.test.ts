import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { lastScreenShieldPayload, pushScreenShieldToNative } from '../../app/useScreenShieldSyncEffect';

describe('Windows status request', () => {
  it('re-sends the schedule the app pushed, never one rebuilt without the real nights', () => {
    const source = readFileSync('src/components/lifeProfile/ShieldCapabilityStatus.tsx', 'utf8');
    expect(source).toContain('lastScreenShieldPayload()');
    expect(source).not.toContain("type: 'screenShieldSync', payload }");
  });
  it('remembers the last pushed schedule', () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
    Object.defineProperty(globalThis, 'window', { value: { DayRhythmNative: { syncScreenShield: () => {} } }, configurable: true });
    const payload = { enabled: true, pcGrayscale: false, snoozeUntilEpochMs: 0, stages: [] };
    pushScreenShieldToNative(payload);
    expect(lastScreenShieldPayload()).toEqual(payload);
    if (original) Object.defineProperty(globalThis, 'window', original);
    else Reflect.deleteProperty(globalThis, 'window');
  });
});
