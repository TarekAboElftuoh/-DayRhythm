import { describe, it, expect } from 'vitest';
import { DEFAULT_SUNLIGHT_SETTINGS, PrayerTimeItem, SunlightSettings } from '../../types/dayrhythm';
import { computeDailySunlightSessions } from '../sunlightEngine';
import { shiftSessionAvoidingBlocks, type MinuteBlock } from '../sunlight/hardBlockShift';

const SUNRISE = 360;
const DHUHR = 720;
const MAGHRIB = 1080;
const NOON_WINDOW_START = DHUHR - 60; // 660 (flexible noon window opens 60 min before Dhuhr)
const NOON_WINDOW_END = DHUHR + 180; // 900

const prayers = [
  { id: 'sunrise', adhanMinutes: SUNRISE },
  { id: 'dhuhr', adhanMinutes: DHUHR },
  { id: 'maghrib', adhanMinutes: MAGHRIB },
] as PrayerTimeItem[];

function settingsWith(
  sessionId: 'noon' | 'evening',
  customMinutes: number
): SunlightSettings {
  return {
    ...DEFAULT_SUNLIGHT_SETTINGS,
    sessions: {
      ...DEFAULT_SUNLIGHT_SETTINGS.sessions,
      [sessionId]: {
        ...DEFAULT_SUNLIGHT_SETTINGS.sessions[sessionId],
        autoDuration: false,
        customMinutes,
      },
    },
  };
}

function noon(hardBlocks: MinuteBlock[] | undefined, customMinutes = 15, nowMinutes = 0) {
  const sessions = computeDailySunlightSessions(
    prayers,
    null,
    settingsWith('noon', customMinutes),
    nowMinutes,
    hardBlocks
  );
  const s = sessions.find((x) => x.id === 'noon');
  if (!s) throw new Error('noon session missing');
  return s;
}

describe('sunlight shift around hard blocks', () => {
  it('1. no blocks: noon start stays at dhuhr', () => {
    const s = noon([]);
    expect(s.startMinutes).toBe(DHUHR);
    expect(s.durationMinutes).toBe(15);
  });

  it('2. dhuhr silence block: start = adhan + silence (10 min)', () => {
    // Inclusive block [dhuhr, dhuhr+9] = 10-minute silence.
    const s = noon([[DHUHR, DHUHR + 9]]);
    expect(s.startMinutes).toBe(DHUHR + 10);
  });

  it('3. Friday: start = adhan + 50 min (modelled as a 50-min blocked window)', () => {
    // Engine has no weekday input; the Friday window arrives as an explicit block.
    const s = noon([[DHUHR, DHUHR + 49]]);
    expect(s.startMinutes).toBe(DHUHR + 50);
  });

  it('4. sleep overlapping the window: shifts past it', () => {
    const sleep: MinuteBlock = [700, 760];
    const s = noon([sleep]);
    expect(s.startMinutes).toBe(761);
    expect(s.durationMinutes).toBe(15);
  });

  it('5. isHardBlock item at dhuhr+20: shifts past it', () => {
    // 30-min session overlaps a single-minute item at dhuhr+20 -> first free minute is +21.
    const s = noon([[DHUHR + 20, DHUHR + 20]], 30);
    expect(s.startMinutes).toBe(DHUHR + 21);
    expect(s.durationMinutes).toBe(30);
  });

  it('6. window blocked except a 7-min gap: duration shrinks to 7', () => {
    // Block the full expanded window [660, 833] + [841, 900] leaves free [834, 840] = 7 minutes.
    const s = noon([
      [NOON_WINDOW_START, DHUHR + 113],
      [DHUHR + 121, NOON_WINDOW_END],
    ]);
    expect(s.startMinutes).toBe(DHUHR + 114);
    expect(s.durationMinutes).toBe(7);
  });

  it('7. window fully blocked: conflict true, start = dhuhr', () => {
    const blocks: MinuteBlock[] = [[NOON_WINDOW_START, NOON_WINDOW_END]];
    const res = shiftSessionAvoidingBlocks(DHUHR, 15, NOON_WINDOW_END, blocks);
    expect(res.conflict).toBe(true);
    expect(res.start).toBe(DHUHR);
    expect(res.dur).toBe(15);

    const s = noon(blocks);
    expect(s.startMinutes).toBe(DHUHR);
  });

  it('8. midnight-wrapping block is split and avoided', () => {
    // Wrapping block [1430, 20] -> [1430, 1440] and [0, 20].
    const wrap: MinuteBlock[] = [[1430, 20]];

    // Session on the late-night side: overlaps the [1430, 1440] half.
    const late = shiftSessionAvoidingBlocks(1425, 10, 1500, wrap);
    expect(late.conflict).toBe(false);
    expect(late.start).toBe(1441);

    // Session on the early-morning side: overlaps the [0, 20] half.
    const early = shiftSessionAvoidingBlocks(0, 10, 100, wrap);
    expect(early.conflict).toBe(false);
    expect(early.start).toBe(21);
  });

  it('9. evening cap stays at maghrib - 5', () => {
    const sessions = computeDailySunlightSessions(
      prayers,
      null,
      settingsWith('evening', 25),
      0,
      []
    );
    const evening = sessions.find((x) => x.id === 'evening');
    expect(evening).toBeDefined();
    expect(evening!.endMinutes).toBe(MAGHRIB - 5);
    expect(evening!.durationMinutes).toBe(25);
  });

  it('10. canSnooze uses the shifted (shrunk) duration', () => {
    // Shrinks to 7. now + 5 + 7 = 840 <= windowEnd (840) -> true.
    // With the unshrunk 15 min it would be 848 -> false.
    const s = noon(
      [
        [NOON_WINDOW_START, DHUHR + 113],
        [DHUHR + 121, NOON_WINDOW_END],
      ],
      15,
      828
    );
    expect(s.durationMinutes).toBe(7);
    expect(s.canSnooze).toBe(true);
  });

  it('11. engine without hardBlocks deep-equals the omitted-argument output', () => {
    const omitted = computeDailySunlightSessions(prayers, null, settingsWith('noon', 15), 0);
    const explicitUndefined = computeDailySunlightSessions(
      prayers,
      null,
      settingsWith('noon', 15),
      0,
      undefined
    );
    expect(explicitUndefined).toEqual(omitted);
  });
});
