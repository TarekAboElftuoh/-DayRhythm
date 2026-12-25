package app.dayrhythm.mobile;

import static org.junit.Assert.*;

import java.util.Collections;
import java.util.List;
import org.junit.Test;

public class MedicationHotfixTest {
    @Test public void lockedAndRecalculatedPrayerDoseShareIdentityAcrossRestart() {
        String id = "med_2026-01-02_m_1_anchor_08:00";
        List<String> locked = DirectBootAlarms.doseKeys("", id);
        List<String> page = DirectBootAlarms.doseKeys("med_m_1_2026-01-02_480", id);
        assertFalse(Collections.disjoint(locked, page));
        assertTrue(Collections.disjoint(page, DirectBootAlarms.doseKeys("med_m_1_2026-01-02_840",
                "med_2026-01-02_m_1_anchor_14:00")));
        assertTrue(Collections.disjoint(page, DirectBootAlarms.doseKeys("med_m_1_2026-01-03_480",
                "med_2026-01-03_m_1_anchor_08:00")));
    }

    @Test public void lateLocalDoseRaisesSafeTimeEvenAfterRenewal() {
        long scheduled = 1_800_000_000_000L;
        NativeMedRuleStore.Safety safety = new NativeMedRuleStore.Safety(360, scheduled - 1);
        assertEquals(scheduled, safety.safeAt(scheduled, 0));
        long safe = safety.safeAt(scheduled, scheduled - 60_000);
        assertEquals(scheduled + 359 * 60_000L, safe);
        assertTrue(MedicationDose.requiresConfirmation(scheduled, safe));
        assertFalse(MedicationDose.requiresConfirmation(safe, safe));
        assertEquals(safe, new NativeMedRuleStore.Safety(360, safe).safeAt(scheduled, 0));
    }

    @Test public void eachConsumedLockedSlotRenewsEvenIfPlaybackFails() {
        int[] count = {0};
        Runnable renew = () -> count[0]++;
        for (int day = 0; day < 10; day++) DirectBootAlarms.consume(() -> {}, renew);
        try {
            DirectBootAlarms.consume(() -> { throw new IllegalStateException(); }, renew);
            fail();
        } catch (IllegalStateException expected) {
            assertEquals(11, count[0]);
        }
    }
}
