package app.dayrhythm.mobile;

import static org.junit.Assert.*;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.junit.Test;

import java.util.List;

public class MissedDosesTest {
    private static final long NOW = 1_800_000_000_000L;
    private static final String KEY = "med_m1_2026-12-31_480";

    private static JSONObject dose(String kind, String key, long at) throws JSONException {
        return new JSONObject().put("kind", kind).put("occurrenceKey", key).put("id", "med_" + key).put("triggerAtMs", at);
    }

    // Phone off at 07:59, back at 08:02: the 08:00 dose must be reported.
    @Test public void aDoseDueWhileThePhoneWasOffIsReported() throws JSONException {
        JSONArray batch = new JSONArray().put(dose("medication", KEY, NOW - 2 * 60_000L));
        List<MissedDoses.Due> due = MissedDoses.select(batch, NOW, 0L, d -> false);
        assertEquals(1, due.size());
        assertEquals(KEY, due.get(0).dose());
    }

    @Test public void futureOldAnsweredAndOtherKindsAreNot() throws JSONException {
        JSONArray batch = new JSONArray()
                .put(dose("medication", KEY, NOW + 60_000L))
                .put(dose("medication", KEY, NOW - MissedDoses.WINDOW_MS))
                .put(dose("water", KEY, NOW - 60_000L));
        assertTrue(MissedDoses.select(batch, NOW, 0L, d -> false).isEmpty());
        JSONArray taken = new JSONArray().put(dose("medication", KEY, NOW - 60_000L));
        assertTrue(MissedDoses.select(taken, NOW, 0L, d -> KEY.equals(d.key())).isEmpty());
    }

    @Test public void anAlarmStillOnItsWayIsLeftAlone() throws JSONException {
        JSONArray batch = new JSONArray().put(dose("medication", KEY, NOW - 30_000L));
        assertTrue(MissedDoses.select(batch, NOW, 90_000L, d -> false).isEmpty());
        assertEquals(1, MissedDoses.select(batch, NOW, 0L, d -> false).size());
    }

    @Test public void aDoseAndItsFollowUpCountOnce() throws JSONException {
        JSONArray batch = new JSONArray()
                .put(dose("medication", KEY, NOW - 40 * 60_000L))
                .put(dose("medication", KEY + "__followup", NOW - 10 * 60_000L));
        assertEquals(1, MissedDoses.select(batch, NOW, 0L, d -> false).size());
    }

    @Test public void lockedSlotsUseTheirOwnTimeField() throws JSONException {
        JSONArray slots = new JSONArray().put(new JSONObject().put("kind", "medication")
                .put("occurrenceKey", KEY).put("id", "x").put("at", NOW - 60_000L));
        assertEquals(1, MissedDoses.select(slots, NOW, 0L, d -> false).size());
    }
}
