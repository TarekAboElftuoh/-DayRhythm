import { describe, expect, it } from 'vitest';
import { parseWindowsShieldStatus, readAndroidShieldReport, stageLabel } from './shieldCapability';

describe('shield capability', () => {
  it('reports only what the host actually sends', () => {
    expect(readAndroidShieldReport(undefined)).toBeNull();
    expect(readAndroidShieldReport({ getScreenShieldStatus: () => '{"activeStage":2}' })).toEqual({ capability: null, activeStage: 2 });
    expect(parseWindowsShieldStatus({ type: 'screenShieldStatus', hdrBypassed: true, brightnessMethod: 'software', activeStage: 1 })?.hdrBypassed).toBe(true);
    expect(parseWindowsShieldStatus({ type: 'other' })).toBeNull();
    expect([stageLabel(0), stageLabel(3), stageLabel(null)]).toEqual(['غير نشط', 'المرحلة 3', 'غير متاح']);
  });
});
