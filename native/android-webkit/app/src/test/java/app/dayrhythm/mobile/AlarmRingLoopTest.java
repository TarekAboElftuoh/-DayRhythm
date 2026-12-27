package app.dayrhythm.mobile;

import org.junit.Test;

import static org.junit.Assert.assertEquals;

/** Pins the ring's volume and timing numbers as they were before AlarmRingLoop was split out. */
public class AlarmRingLoopTest {
    @Test public void volumeIsTheProductOfLiftFadeAndFocus() {
        assertEquals(1f, AlarmRingLoop.effectiveGain(1f, 1f, 1f), 0f);
        assertEquals(0.075f, AlarmRingLoop.effectiveGain(0.5f, 0.5f, 0.3f), 1e-6f);
    }

    @Test public void liftLowersInTwelveStepsToAQuarter() {
        float gain = 1f;
        int steps = 0;
        while (gain > AlarmRingLoop.LIFT_FLOOR) {
            gain = AlarmRingLoop.liftStep(gain);
            steps++;
        }
        assertEquals(12, steps);
        assertEquals(0.25f, gain, 0f);
        assertEquals(0.25f, AlarmRingLoop.liftStep(gain), 0f);
    }

    @Test public void wakeFadeRisesFromMinus36DbOverFifteenSeconds() {
        assertEquals(0.015849f, AlarmRingLoop.fadeCurve(0), 1e-6f);
        assertEquals(0.125893f, AlarmRingLoop.fadeCurve(7500), 1e-6f);
        assertEquals(1f, AlarmRingLoop.fadeCurve(15_000), 0f);
        assertEquals(1f, AlarmRingLoop.fadeCurve(60_000), 0f);
    }

    @Test public void ringLimitAndSafetyTimeout() {
        assertEquals(1, AlarmRingLoop.ringLimit(true, 4));
        assertEquals(4, AlarmRingLoop.ringLimit(false, 4));
        assertEquals(0, AlarmRingLoop.ringLimit(false, 0));
        assertEquals(0, AlarmRingLoop.ringLimit(false, -1));
        assertEquals(70_000L, AlarmRingLoop.timeoutMs(4, 2000, true, 4));
        assertEquals(60_000L, AlarmRingLoop.timeoutMs(0, 2000, true, -1));
        assertEquals(60_000L, AlarmRingLoop.timeoutMs(0, 2000, false, 0));
        assertEquals(14_000L, AlarmRingLoop.timeoutMs(0, 2000, false, -1));
    }
}
