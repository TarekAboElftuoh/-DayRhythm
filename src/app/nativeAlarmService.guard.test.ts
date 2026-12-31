import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (name: string) =>
  readFileSync(`native/android-webkit/app/src/main/java/app/dayrhythm/mobile/${name}.java`, 'utf8');

// Native audit P1-5: an exact alarm must bring the foreground service back after a process kill.
describe('alarm restarts the sync service', () => {
  it('starts it on the exact fire path, after the ring', () => {
    expect(read('ReminderAlarmReceiver')).toMatch(
      /AlarmFirePipeline\.onFire\([\s\S]{0,200}?SyncServiceIntents\.startFromExactAlarm\(context\);/,
    );
  });

  it('allows that start from the background', () => {
    expect(read('SyncServiceIntents')).toMatch(
      /void startFromExactAlarm\(Context context\)[\s\S]{0,200}?new Intent\(context, DayRhythmSyncService\.class\), true\)/,
    );
  });
});
