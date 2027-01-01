import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { TaskSoundCategory } from '../types/dayrhythm';
import { isAlertSoundMuted, type SoundRule } from './alertAudioPolicy';
import { buildCloudAlertTrigger } from './cloudAlertTrigger';

const pipeline = readFileSync(
  'native/android-webkit/app/src/main/java/app/dayrhythm/mobile/AlarmFirePipeline.java', 'utf8',
);

const mutedOnPc = (muted: boolean) => {
  const { kind, options } = buildCloudAlertTrigger({
    title: '📅 Meeting', kind: 'event' as TaskSoundCategory, occurrenceKey: 'gcal_x_2027-01-01_810',
    soundFamily: 'meeting', muted,
  });
  return isAlertSoundMuted(
    { category: kind, soundRule: options.soundRule as SoundRule | undefined, occurrenceKey: 'gcal_x_2027-01-01_810' },
    { type: 'none' },
  );
};

// The phone's Alert Slider on Silent used to silence the PC too: every silent alert was relayed as muted.
describe('an alert the phone silenced, relayed to the PC', () => {
  it('asks the policy whether the silence counts on other devices', () => {
    const silenced = pipeline.slice(pipeline.indexOf('if (SilencePolicy.silences(context, kind, alarmId, fusionJson)) {'));
    const relay = /sendAlarmTrigger\([\s\S]*?\);/.exec(silenced)?.[0] ?? '';
    expect(relay).toContain('SilencePolicy.relaysMuted(context, kind, alarmId, fusionJson)');
  });

  it('rings on the PC unless it is marked muted', () => {
    expect(mutedOnPc(false)).toBe(false);
    expect(mutedOnPc(true)).toBe(true);
  });
});
