import { describe, expect, it } from 'vitest';
import { enforceCoreFloor } from '../../rhythm/sleepSolver/coreFloor';
import { placeNap } from '../../rhythm/sleepSolver/restPlacement';
import type { DayAnchors } from '../../rhythm/sleepSolver/solverTypes';
import { sleepRulesFor } from '../../rhythm/seasonalSleep';

const day: DayAnchors = {
  fajrMin: 240, fajrEndMin: 280, sunriseMin: 330, dhuhrMin: 720, dhuhrEndMin: 740, asrMin: 940, maghribMin: 1140,
  ishaMin: 1230, ishaEndMin: 1250, utcOffsetMin: 0, isFasting: false, isRamadan: false, isWorkDay: false,
  workEndMin: 0, prayerBusy: [], workBusy: [], eventBusy: [], sunBusy: [], morningSunEndMin: null,
};

describe('#4 the Sunnah nap switch under the default strategy', () => {
  const nap = (sunnahNapMin: number, needMin: number) => placeNap(day, sleepRulesFor({ sunnahNapMin }), needMin, 2700, null);

  it('on: a 20-minute nap on a night that met the target; off: none', () => {
    expect(nap(20, 0)?.sleepMin).toBe(20);
    expect(nap(0, 0)).toBeNull();
  });

  it('off never removes the recovery nap after a short night', () => {
    expect(nap(0, 120)?.sleepMin).toBe(90);
    expect(nap(20, 120)?.sleepMin).toBe(90);
  });
});

describe('#7 daytime recovery never exceeds what the night left', () => {
  it.each([225, 240, 250, 269])('a %i-minute night against 450', (night) => {
    const { core } = enforceCoreFloor(day, sleepRulesFor({}), night);
    expect(core).toMatchObject({ isCore: true, sleepMin: 450 - night });
  });

  it('still fills a skipped night and holds the cap for smaller targets', () => {
    expect(enforceCoreFloor(day, sleepRulesFor({}), 0).core?.sleepMin).toBe(450);
    expect(enforceCoreFloor(day, sleepRulesFor({ targetSleepMin: 300 }), 100).core?.sleepMin).toBe(200);
    expect(enforceCoreFloor(day, sleepRulesFor({ targetSleepMin: 270 }), 260))
      .toMatchObject({ core: null, coreFeasible: true, coreShortfallMin: 0 });
  });
});
