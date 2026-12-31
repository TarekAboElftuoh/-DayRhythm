package app.dayrhythm.mobile;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

import java.util.HashMap;
import java.util.Map;
import java.util.function.Predicate;

import static org.junit.Assert.*;

public class WaterSnoozeTest {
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

    /** A page's widget pushes in order, the way the phone records them. */
    private static final class Phone {
        private final Map<String, Object> marks = new HashMap<>();
        private JSONObject stored;

        boolean push(String day, int count) throws Exception {
            String json = new JSONObject().put("hydration", new JSONObject().put("dateIso", day).put("count", count)).toString();
            int seen = WaterSnooze.highest((String) marks.getOrDefault("day", ""), (int) marks.getOrDefault("cups", -1), stored, day);
            marks.put("day", day);
            marks.put("cups", Math.max(seen, count));
            stored = new JSONObject(json);
            return seen >= 0 && count > seen;
        }
    }

    @Test public void aNewCupTodayCounts() throws Exception {
        Phone phone = new Phone();
        assertFalse(phone.push("2026-12-31", 2));
        assertTrue(phone.push("2026-12-31", 3));
    }

    @Test public void aCountThatDipsAndComesBackIsNotANewCup() throws Exception {
        Phone phone = new Phone();
        phone.push("2026-12-31", 3);
        assertFalse(phone.push("2026-12-31", 0));
        assertFalse(phone.push("2026-12-31", 3));
        assertFalse(phone.push("2026-12-31", 0));
        assertTrue(phone.push("2026-12-31", 4));
    }

    @Test public void aNewDayStartsOver() throws Exception {
        Phone phone = new Phone();
        phone.push("2026-12-31", 5);
        assertFalse(phone.push("2027-01-01", 0));
        assertTrue(phone.push("2027-01-01", 1));
    }
}
