import { describe, expect, it } from 'vitest';
import { earlyEndSilenceMinutes } from '../../../app/useActiveSanctuary';

describe('ending silence early', () => {
  it('lasts until the current window ends, wrapping midnight', () => {
    expect(earlyEndSilenceMinutes({ type: 'prayer', labelAr: '', vibrateOnly: true, endsAtMin: 740 }, 720)).toBe(20);
    expect(earlyEndSilenceMinutes({ type: 'sleep', labelAr: '', vibrateOnly: false, endsAtMin: 300 }, 1430)).toBe(310);
  });

  it('does nothing with no prayer or sleep silence, so the next prayer stays silent', () => {
    for (const type of ['none', 'meeting'] as const) {
      expect(earlyEndSilenceMinutes({ type, labelAr: '', vibrateOnly: false }, 720)).toBeNull();
    }
  });
});
