import { describe, expect, it } from 'vitest';
import type { PhoneBatteryTelemetry } from '../../types/dayrhythm';
import { shouldShowChargingCard } from './DashboardStatusStrip';

const baseBattery = (overrides: Partial<PhoneBatteryTelemetry> = {}): PhoneBatteryTelemetry => ({
  levelPct: 65,
  charging: true,
  chargeLimitPct: 90,
  updatedAtMs: Date.now(),
  deviceLabel: 'OnePlus 12R',
  ...overrides,
});

describe('shouldShowChargingCard', () => {
  it('stays visible while charging below the active limit regardless of heartbeat age or clock skew', () => {
    const staleHeartbeat = baseBattery({ updatedAtMs: Date.now() - 20 * 60_000, levelPct: 72 });
    const futureSkew = baseBattery({ updatedAtMs: Date.now() + 60_000, levelPct: 89 });
    expect(shouldShowChargingCard(staleHeartbeat, 90)).toBe(true);
    expect(shouldShowChargingCard(futureSkew, 90)).toBe(true);
  });

  it('hides once battery reaches phoneChargeLimitPct so the limit alert takes over', () => {
    expect(shouldShowChargingCard(baseBattery({ levelPct: 89 }), 90)).toBe(true);
    expect(shouldShowChargingCard(baseBattery({ levelPct: 90 }), 90)).toBe(false);
    expect(shouldShowChargingCard(baseBattery({ levelPct: 95 }), 90)).toBe(false);
  });

  it('reacts immediately when the synced phoneChargeLimitPct changes', () => {
    const at87 = baseBattery({ levelPct: 87, chargeLimitPct: 90 });
    expect(shouldShowChargingCard(at87, 85)).toBe(false);
    expect(shouldShowChargingCard(at87, 95)).toBe(true);
  });

  it('hides immediately when unplugged or missing telemetry', () => {
    expect(shouldShowChargingCard(baseBattery({ charging: false, levelPct: 50 }), 90)).toBe(false);
    expect(shouldShowChargingCard(null, 90)).toBe(false);
  });
});
