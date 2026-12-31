package app.dayrhythm.mobile;

import static org.junit.Assert.*;

import org.junit.Test;

import java.util.List;

public class UpdateGateTest {
    private static final long NOW = 1_800_000_000_000L;

    @Test public void anUpdateWaitsForARingingAlert() {
        assertFalse(UpdateGate.quiet(NOW, NOW - 20_000L, List.of()));
    }

    @Test public void anUpdateWaitsForAnAlarmInTheNextTenMinutes() {
        assertFalse(UpdateGate.quiet(NOW, 0L, List.of(NOW + UpdateGate.QUIET_MS)));
        assertFalse(UpdateGate.quiet(NOW, 0L, List.of(NOW - 30_000L)));
    }

    @Test public void leftoverAlertsAndFarAlarmsDoNotBlockIt() {
        assertTrue(UpdateGate.quiet(NOW, NOW - 31 * 60_000L,
                List.of(0L, NOW - 5 * 60_000L, NOW + UpdateGate.QUIET_MS + 1)));
    }
}
