package app.dayrhythm.mobile;

import org.junit.Test;

import static org.junit.Assert.*;

public class ScreenShieldWakeTest {
    @Test public void onlyANightWakeAlarmEndsTheShield() {
        assertTrue(ScreenShieldScheduler.isWakeAlarm("wake_2027-01-10"));
        assertTrue(ScreenShieldScheduler.isWakeAlarm("suhoor_2027-01-10"));
        assertFalse(ScreenShieldScheduler.isWakeAlarm("wake_core_2027-01-10"));
        assertFalse(ScreenShieldScheduler.isWakeAlarm("sleep_2027-01-10"));
        assertFalse(ScreenShieldScheduler.isWakeAlarm(null));
    }

    @Test public void anAnsweredAlarmSilencesItsOwnNightOnly() {
        assertTrue(ScreenShieldScheduler.inWindow(200, 100, 600, 0));
        assertFalse(ScreenShieldScheduler.inWindow(300, 100, 600, 250));
        assertTrue("the next night", ScreenShieldScheduler.inWindow(1100, 1000, 1600, 250));
        assertFalse(ScreenShieldScheduler.inWindow(600, 100, 600, 0));
    }
}
