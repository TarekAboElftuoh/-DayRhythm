import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const JAVA = 'native/android-webkit/app/src/main/java/app/dayrhythm/mobile';
const java = (name: string) => readFileSync(`${JAVA}/${name}.java`, 'utf8');

describe('Android alarm voice commands run for real', () => {
  it('dispatches a recognized word instead of previewing it', () => {
    expect(java('AlarmVoiceHub')).toContain('static final boolean TEST_MODE = false;');
  });

  it('tells the web card, so the trial notice goes away', () => {
    expect(java('VoiceAlarmBridge')).toContain('.put("testMode", AlarmVoiceHub.TEST_MODE)');
  });

  it('still says why the microphone could not listen', () => {
    const exits = java('VoiceExit');
    expect(exits).toContain('AlarmVoiceHub.TEST_MODE || fixable() ? cue : ""');
    for (const why of ['PERMISSION', 'IN_CALL', 'ACCOUNT', 'RECOGNIZER', 'MIC_START', 'MIC_SILENCED', 'MIC_READ']) {
      expect(exits).toMatch(new RegExp(`case [^;]*\\b${why}\\b`));
    }
  });
});
