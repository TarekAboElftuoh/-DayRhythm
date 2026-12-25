package app.dayrhythm.mobile;

import static org.junit.Assert.*;

import android.content.Context;
import android.content.ContextWrapper;
import android.content.SharedPreferences;
import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.BiFunction;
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

    // alreadyFired is the gate onFire, the locked path and immediate delivery all return early on.
    @Test public void earlyTakeSuppressesTheAlarmUntilUndone() {
        Context phone = phone();
        String key = "med_m_1_2026-01-02_480";
        long tap = System.currentTimeMillis();

        NativeMedRuleStore.taken(phone, "m_1", key, tap);
        assertTrue(DirectBootAlarms.alreadyFired(phone, "medication", key, "med_2026-01-02_m_1_08:00"));

        NativeMedRuleStore.unmarkTaken(phone, key);
        assertFalse(DirectBootAlarms.alreadyFired(phone, "medication", key, "med_2026-01-02_m_1_08:00"));
        assertTrue(DirectBootAlarms.alreadyFired(phone, "medication", key, "med_2026-01-02_m_1_08:00"));
    }

    @Test public void widgetUndoClearsTheMarkerBeforeRearming() {
        Context phone = phone();
        String key = "med_m_1_2026-01-02_480";
        NativeMedRuleStore.taken(phone, "m_1", key, System.currentTimeMillis());

        List<Boolean> suppressedAtRearm = new ArrayList<>();
        HealthActions.release(() -> NativeMedRuleStore.unmarkTaken(phone, key),
                () -> suppressedAtRearm.add(DirectBootAlarms.alreadyFired(phone, "medication", key, "")));

        assertEquals(Collections.singletonList(false), suppressedAtRearm);
    }

    /** In-memory preferences; enough of a Context for the delivery marker. */
    private static Context phone() {
        Map<String, Map<String, Object>> files = new HashMap<>();
        return new ContextWrapper(null) {
            @Override public boolean isDeviceProtectedStorage() {
                return true;
            }

            @Override public SharedPreferences getSharedPreferences(String name, int mode) {
                Map<String, Object> values = files.computeIfAbsent(name, n -> new HashMap<>());
                Object[] editor = new Object[1];
                editor[0] = proxy(SharedPreferences.Editor.class, (method, args) -> {
                    if (method.startsWith("put")) values.put((String) args[0], args[1]);
                    if ("remove".equals(method)) values.remove((String) args[0]);
                    if ("commit".equals(method)) return true;
                    return "apply".equals(method) ? null : editor[0];
                });
                return proxy(SharedPreferences.class, (method, args) -> switch (method) {
                    case "edit" -> editor[0];
                    case "getAll" -> new HashMap<>(values);
                    case "contains" -> values.containsKey((String) args[0]);
                    default -> values.getOrDefault((String) args[0], args[1]);
                });
            }
        };
    }

    private static <T> T proxy(Class<T> type, BiFunction<String, Object[], Object> call) {
        return type.cast(Proxy.newProxyInstance(type.getClassLoader(), new Class<?>[] {type},
                (self, method, args) -> call.apply(method.getName(), args)));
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
