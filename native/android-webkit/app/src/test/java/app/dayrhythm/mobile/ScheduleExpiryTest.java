package app.dayrhythm.mobile;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class ScheduleExpiryTest {
    @Test
    public void expiredScheduleIsNeverReportedComplete() {
        String[] card = ScheduleAdvancer.idleCard(false);
        assertEquals("none", card[0]);
        assertNotEquals("✅", card[1]);
        assertEquals("افتح التطبيق لتحديث تنبيهات اليوم", card[2]);
    }

    @Test
    public void pendingRenewalRequiresRefreshEvenWhenNoOtherItemsRemain() {
        String[] card = ScheduleAdvancer.idleCard(true);
        assertEquals("none", card[0]);
        assertEquals("افتح التطبيق لتحديث تنبيهات اليوم", card[2]);
    }

    @Test
    public void batchCapHoldsAWeekOfDoses() {
        assertTrue(ExactAlarmScheduler.MAX_BATCH_ITEMS >= 120);
    }
}
