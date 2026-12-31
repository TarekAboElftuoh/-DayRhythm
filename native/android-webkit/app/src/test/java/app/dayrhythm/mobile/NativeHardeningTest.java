package app.dayrhythm.mobile;

import static org.junit.Assert.*;

import org.json.JSONException;
import org.json.JSONObject;
import org.junit.Test;

import java.nio.charset.StandardCharsets;
import java.util.Base64;

public class NativeHardeningTest {
    private static final long NOW = 1_800_000_000_000L;
    private static final long TODAY = NOW - 3_600_000L;

    // Native audit P1-4.
    @Test public void aPcClockAheadCannotBlockLaterSchedules() {
        long nextYear = NOW + 31_536_000_000L;
        assertFalse(PcScheduleGate.newer(nextYear, 0, 0, NOW, TODAY));
        assertTrue(PcScheduleGate.newer(NOW, nextYear, 0, NOW, TODAY));
        assertTrue(PcScheduleGate.newer(NOW + 60_000L, 0, 0, NOW, TODAY));
        assertFalse(PcScheduleGate.newer(NOW - 1, NOW, 0, NOW, TODAY));
    }

    // Native audit P1-6.
    @Test public void theLockedCopyHasNoMedicineText() throws JSONException {
        String full = "{\"meds\":[{\"id\":\"m1\",\"name\":\"Secretin\",\"title\":\"Dose Secretin\","
                + "\"doses\":[{\"id\":\"d\",\"body\":\"Secretin note\"}],"
                + "\"fastDoses\":[{\"id\":\"f\",\"body\":\"Secretin fast\"}]}]}";
        String blank = MedRuleVault.blank(full);
        assertFalse(blank.contains("Secretin"));
        assertEquals("m1", new JSONObject(blank).getJSONArray("meds").getJSONObject(0).getString("id"));
    }

    // Native audit P1-7.
    @Test public void theTokenExpiryComesFromTheToken() {
        String payload = Base64.getUrlEncoder().withoutPadding()
                .encodeToString("{\"exp\":1800000000}".getBytes(StandardCharsets.UTF_8));
        assertEquals(NOW, FirebaseRestAuth.expiryMs("h." + payload + ".s", 7L));
        assertEquals(7L, FirebaseRestAuth.expiryMs("not-a-jwt", 7L));
    }
}
