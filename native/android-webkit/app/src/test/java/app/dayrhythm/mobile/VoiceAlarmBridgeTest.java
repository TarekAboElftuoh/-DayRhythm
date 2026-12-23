package app.dayrhythm.mobile;

import org.junit.Test;

import static app.dayrhythm.mobile.VoiceAlarmBridge.valid;
import static org.junit.Assert.*;

public class VoiceAlarmBridgeTest {
    @Test public void contract32Requests() {
        for (String op : new String[]{"status", "mic.request", "model.download", "enroll.start",
                "enroll.cancel", "enroll.finish", "delete"}) {
            assertTrue(valid(1, op, null, 2));
            assertFalse(valid(1, op, "done", 3));
            assertFalse(valid(1, op, null, 3));
        }
        for (String word : new String[]{"done", "snooze", "dismiss"})
            assertTrue(valid(1, "enroll.record", word, 3));
    }

    @Test public void rejectsUnknownVersionsOperationsAndMalformedWords() {
        for (Object v : new Object[]{null, "1", 0, 2, true}) assertFalse(valid(v, "delete", null, 2));
        for (Object op : new Object[]{null, true, "dispatch", "enroll", "DELETE"})
            assertFalse(valid(1, op, null, 2));
        for (Object word : new Object[]{null, "DONE", "تم", 2, "done "})
            assertFalse(valid(1, "enroll.record", word, 3));
        assertFalse(valid(1, "enroll.record", "done", 4));
    }
}
