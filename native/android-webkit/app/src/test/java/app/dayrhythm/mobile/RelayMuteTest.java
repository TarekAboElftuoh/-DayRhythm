package app.dayrhythm.mobile;

import static org.junit.Assert.*;

import android.content.Context;
import android.content.ContextWrapper;
import android.content.SharedPreferences;
import java.lang.reflect.Proxy;
import java.util.HashMap;
import java.util.Map;
import org.junit.Test;

/** An alert silenced on the phone is relayed to the PC. Only silence that counts on every device goes with it. */
public class RelayMuteTest {
    private static final String EVENT = "gcal_primary_x_2027-01-01_810";

    @Test public void aSilentAlertSliderDoesNotMuteThePc() {
        assertFalse(SilencePolicy.relaysMuted(phone(Map.of()), "event", EVENT, ""));
        assertFalse(SilencePolicy.relaysMuted(phone(Map.of()), "medication", "med_2027-01-01_m_1_08:00", ""));
    }

    @Test public void prayerSilenceStillTravels() {
        Context phone = phone(Map.of(PrayerSilence.KEY_WINDOWS, aroundNow()));
        assertTrue(SilencePolicy.relaysMuted(phone, "event", EVENT, ""));
        assertFalse("the adhan itself rings", SilencePolicy.relaysMuted(phone, "prayer", "prayer_asr_2027-01-01", ""));
    }

    @Test public void fullMuteMeetingStillTravels() {
        assertTrue(SilencePolicy.relaysMuted(phone(Map.of("silence_quiet_mode", "mute_audio")), "event", EVENT, ""));
        assertTrue("a meeting set on another device", SilencePolicy.relaysMuted(
                phone(Map.of()), "event", EVENT, "{\"meetingUntilMs\":0}"));
    }

    @Test public void theAlarmsOwnMuteStillTravels() {
        assertTrue(SilencePolicy.relaysMuted(phone(Map.of()), "event", EVENT, "{\"muted\":true}"));
    }

    private static String aroundNow() {
        long now = System.currentTimeMillis();
        return "[{\"startMs\":" + (now - 60_000) + ",\"endMs\":" + (now + 60_000) + "}]";
    }

    /** Stored silence settings only. Reading the slider (the audio service) fails the test. */
    private static Context phone(Map<String, Object> stored) {
        Map<String, Object> values = new HashMap<>(stored);
        return new ContextWrapper(null) {
            @Override public Object getSystemService(String name) {
                throw new AssertionError("read " + name);
            }

            @Override public SharedPreferences getSharedPreferences(String name, int mode) {
                return (SharedPreferences) Proxy.newProxyInstance(SharedPreferences.class.getClassLoader(),
                        new Class<?>[] {SharedPreferences.class},
                        (self, method, args) -> values.getOrDefault((String) args[0], args[1]));
            }
        };
    }
}
