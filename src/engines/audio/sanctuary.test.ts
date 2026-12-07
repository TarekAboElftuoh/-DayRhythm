import { describe, expect, it } from 'vitest';
import { evaluateAudioSanctuary } from './sanctuary';

const bedtimeMin = 22 * 60;
const wakeMin = 5 * 60 + 30;
const todaySuhoorStartMin = 4 * 60 + 30;
const sleep = { bedtimeMin, wakeMin, prayers: [], prayerProfile: {}, meetingActive: false };

describe('Sleep Sanctuary', () => {
  it('ends at today’s Suhoor start on a fasting morning', () => {
    const fasting = { ...sleep, todaySuhoorStartMin };

    expect(evaluateAudioSanctuary({ ...fasting, nowMin: todaySuhoorStartMin - 1 }))
      .toMatchObject({ type: 'sleep', endsAtMin: todaySuhoorStartMin });
    for (const nowMin of [todaySuhoorStartMin, todaySuhoorStartMin + 15, wakeMin - 1]) {
      expect(evaluateAudioSanctuary({ ...fasting, nowMin }).type).toBe('none');
    }
  });

  it('keeps the planned wake time on a non-fasting morning and after a fasting day', () => {
    expect(evaluateAudioSanctuary({ ...sleep, todaySuhoorStartMin: null, nowMin: todaySuhoorStartMin + 15 }))
      .toMatchObject({ type: 'sleep', endsAtMin: wakeMin });
    const fasting = { ...sleep, todaySuhoorStartMin, nowMin: bedtimeMin + 15 };
    expect(evaluateAudioSanctuary(fasting)).toMatchObject({ type: 'sleep', endsAtMin: wakeMin });
  });
});
