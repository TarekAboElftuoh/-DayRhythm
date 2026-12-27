import { describe, expect, it } from 'vitest';
import { MEETING_DURATIONS, meetingDurationLabel, meetingTapAction } from './meetingMode';

describe('meeting mode button', () => {
  it('opens the picker when off and ends the mode when on', () => {
    expect(meetingTapAction('normal')).toBe('open');
    expect(meetingTapAction('mute_audio')).toBe('end');
    expect(meetingTapAction('vibrate_only')).toBe('end');
    expect(meetingTapAction('silent_all')).toBe('end');
  });

  it('labels each duration', () => {
    expect(MEETING_DURATIONS.map(meetingDurationLabel)).toEqual(['15 د', '30 د', '1 س', '2 س', 'مفتوح']);
  });
});
