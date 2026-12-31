package app.dayrhythm.mobile;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

import java.util.function.Predicate;

import static org.junit.Assert.*;

public class WaterSnoozeTest {
    private static String snapshot(String day, int count) throws Exception {
        return new JSONObject().put("hydration", new JSONObject().put("dateIso", day).put("count", count)).toString();
    }

    @Test public void aRefreshThatLeavesAPastCupOutKeepsItsSnooze() throws Exception {
        JSONArray batch = new JSONArray().put(new JSONObject().put("id", "water_2026-12-31_4").put("kind", "water"));
        Predicate<String> stale = StaleItemSlots.stale(batch, 60, null, new JSONObject());
        // Ringing alerts and code reservation keep the old rule; only snoozes are spared.
        assertTrue(stale.test("water_2026-12-31_3"));
        assertFalse(WaterSnooze.keeping(stale).test("water_2026-12-31_3"));
    }

    @Test public void otherSnoozesAreStillDroppedByTheBatch() {
        Predicate<String> keeping = WaterSnooze.keeping(id -> true);
        assertTrue(keeping.test("med_m1_2026-12-31_600"));
        assertTrue(keeping.test("habit_2026-12-31_read_600"));
    }

    @Test public void aNewCupTodayCounts() throws Exception {
        assertTrue(WaterSnooze.cupLogged(new JSONObject(snapshot("2026-12-31", 2)), snapshot("2026-12-31", 3)));
    }

    @Test public void anUnchangedCountAnUndoANewDayOrNoSnapshotDoNot() throws Exception {
        JSONObject before = new JSONObject(snapshot("2026-12-31", 2));
        assertFalse(WaterSnooze.cupLogged(before, snapshot("2026-12-31", 2)));
        assertFalse(WaterSnooze.cupLogged(before, snapshot("2026-12-31", 1)));
        assertFalse(WaterSnooze.cupLogged(before, snapshot("2027-01-01", 3)));
        assertFalse(WaterSnooze.cupLogged(null, snapshot("2026-12-31", 3)));
        assertFalse(WaterSnooze.cupLogged(before, "not json"));
        assertFalse(WaterSnooze.cupLogged(new JSONObject(), snapshot("2026-12-31", 3)));
    }
}
