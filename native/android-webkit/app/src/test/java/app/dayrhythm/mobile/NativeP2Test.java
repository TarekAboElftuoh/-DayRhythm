package app.dayrhythm.mobile;

import org.junit.Test;

import java.time.ZoneId;
import java.time.ZonedDateTime;

import static org.junit.Assert.*;

public class NativeP2Test {
    private static long at(ZoneId zone, int month, int day, int hour) {
        return ZonedDateTime.of(2026, month, day, hour, 0, 0, 0, zone).toInstant().toEpochMilli();
    }

    @Test public void theNightKeepsItsWallTimeAcrossADaylightSavingChange() {
        ZoneId zone = ZoneId.of("Europe/London"); // forward 29 March, back 25 October
        assertEquals(at(zone, 3, 30, 6), ScreenShieldScheduler.plusLocalDays(at(zone, 3, 28, 6), 2, zone));
        assertEquals(2, ScreenShieldScheduler.daysToRoll(at(zone, 3, 28, 6), at(zone, 3, 29, 7), zone));
        assertEquals(1, ScreenShieldScheduler.daysToRoll(at(zone, 10, 24, 6), at(zone, 10, 24, 6), zone));
        assertEquals(1, ScreenShieldScheduler.daysToRoll(at(zone, 10, 24, 6), at(zone, 10, 25, 5), zone));
    }

    @Test public void theRemoteDismissPollSlowsAfterThirtySeconds() {
        assertTrue(RemoteDismissWatcher.pollDue(29_999, 29));
        assertFalse(RemoteDismissWatcher.pollDue(30_000, 31));
        assertTrue(RemoteDismissWatcher.pollDue(34_000, 35));
    }
}
