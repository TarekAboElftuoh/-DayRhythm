package app.dayrhythm.mobile;

import org.junit.Test;

import static app.dayrhythm.mobile.VoiceAlarmBridge.valid;
import static org.junit.Assert.*;

public class VoiceAlarmBridgeTest {
    @Test public void onlyStatusAndMicRequest() {
        for (String op : new String[]{"status", "mic.request"}) {
            assertTrue(valid(1, op, 2));
            assertFalse(valid(1, op, 3));
        }
    }

    @Test public void rejectsUnknownVersionsAndOperations() {
        for (Object v : new Object[]{null, "1", 0, 2, true}) assertFalse(valid(v, "status", 2));
        for (Object op : new Object[]{null, true, "delete", "enroll.start", "model.download", "STATUS"})
            assertFalse(valid(1, op, 2));
    }
}
