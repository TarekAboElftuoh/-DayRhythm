package app.dayrhythm.mobile;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.util.ArrayList;
import java.util.List;

/** Filling order when a PC batch and the phone's own slots compete for the alarm cap. */
public class PcScheduleMergeTest {
    private static int pc(String id, String kind) {
        return PcScheduleGate.mergePass(id, kind, false, false);
    }

    private static int phone(String id, String kind) {
        return PcScheduleGate.mergePass(id, kind, true, false);
    }

    @Test
    public void dosesWakeAndRenewalFillBeforePhonePrayersAndWater() {
        int prayer = phone("prayer_2026-01-01_isha", "prayer");
        for (int first : new int[] {
                pc("med_2026-01-08_m_1200", "medication"), pc("wake_2026-01-02", "event"),
                pc("suhoor_2026-01-02", "event"), pc("renewal_2026-01-08", "task")}) {
            assertTrue(first < prayer);
        }
        assertTrue(prayer < pc("water_2026-01-01_3", "water"));
        assertTrue(prayer < pc("event_2026-01-01_x_600", "event"));
    }

    @Test
    public void eachSideKeepsOnlyTheSlotsItOwns() {
        assertEquals(PcScheduleGate.SKIP, pc("prayer_2026-01-01_isha", "prayer"));
        assertEquals(PcScheduleGate.SKIP, phone("med_2026-01-01_m_600", "medication"));
        assertEquals(PcScheduleGate.SKIP, PcScheduleGate.mergePass("habit_2026-01-01_h", "habit", false, true));
        assertEquals(phone("prayer_2026-01-01_isha", "prayer"),
                PcScheduleGate.mergePass("sunlight_start_2026-01-01_morning", "event", true, true));
    }

    @Test
    public void aFullBatchLosesWaterNotTheLastDoses() {
        List<String[]> pcBatch = new ArrayList<>();
        for (int i = 0; i < 70; i++) pcBatch.add(new String[] {"water_" + i, "water"});
        for (int i = 0; i < 49; i++) pcBatch.add(new String[] {"med_" + i, "medication"});
        pcBatch.add(new String[] {"renewal_2026-01-08", "task"});
        int doses = 0;
        int renewals = 0;
        int room = ExactAlarmScheduler.MAX_BATCH_ITEMS;
        for (int pass = 0; pass < PcScheduleGate.PASSES; pass++) {
            for (int i = 0; i < 40; i++) if (phone("prayer_" + i, "prayer") == pass && room > 0) room--;
            for (String[] alarm : pcBatch) {
                if (pc(alarm[0], alarm[1]) != pass || room == 0) continue;
                room--;
                if ("medication".equals(alarm[1])) doses++;
                if (alarm[0].startsWith("renewal_")) renewals++;
            }
        }
        assertEquals(49, doses);
        assertEquals(1, renewals);
        assertEquals(0, room);
    }
}
