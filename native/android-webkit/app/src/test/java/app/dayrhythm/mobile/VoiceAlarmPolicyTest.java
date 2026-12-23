package app.dayrhythm.mobile;

import org.junit.Test;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

public class VoiceAlarmPolicyTest {
    private static final String[] COMMANDS = {"تم", "تأجيل", "إلغاء", "done", "snooze", "dismiss"};
    private static final String[] TYPES = {"water", "prayer", "fajr", "event", "calendar", "meeting_event",
            "task", "habit", "walk_health", "deep_work", "focus_work", "pomodoro", "sleep_suhoor",
            "sunlight", "charge"};

    private static void assertBlocked(String kind, String title, boolean quiet) {
        String label = kind + " / " + title;
        assertFalse(label, VoiceAlarmPolicy.isVoiceEligible(kind, title, quiet));
        for (String command : COMMANDS) {
            assertFalse(label + " / " + command,
                    VoiceAlarmPolicy.isVoiceCommandAllowed(kind, title, quiet, command));
        }
    }

    @Test public void dosesNeverAcceptEvenDismiss() {
        assertBlocked("medication", "موعد المساء", false);
        assertBlocked("medication", null, false);
    }

    @Test public void missingAndUnrecognizedKindsFailClosed() {
        for (String kind : new String[] {null, "", " ", "general", "future", "TASK"}) {
            assertBlocked(kind, "موعد المساء", false);
        }
    }

    @Test public void missingTitlesCannotBypassScreening() {
        assertBlocked("task", null, false);
        assertBlocked("habit", " ", false);
    }

    @Test public void silentOrVibrateOnlyOverridesEveryAllowedKind() {
        for (String kind : TYPES) assertBlocked(kind, "موعد المساء", true);
    }

    @Test public void medicationInTitlesBlocksEveryCommand() {
        for (String kind : new String[] {"task", "habit", "event", "calendar", "meeting_event"}) {
            for (String word : new String[] {"دواء", "دوا", "الدوا", "علاج", "جرعة", "جُـرْعَة", "حبوب",
                    "كبسولة", "أنسولين", "إنسولين", "برشام", "فيتامين", "حباية", "حقنة", "أدوية",
                    "💊", "💉", "🩹", "med", "MEDS", "medicine", "Medication", "treatment", "dose",
                    "pills", "pill", "capsule", "insulin", "vitamin", "tablet", "injection"}) {
                assertBlocked(kind, "موعد " + word + " المساء", false);
            }
        }
        assertBlocked("water", "💊", false);
        assertBlocked("prayer", "After prayer: take MED.", false);
    }

    @Test public void medicationMarkersOverridePlainTitlesAndRelayKinds() {
        assertTrue(VoiceAlarmPolicy.hasMedicationMarker("med_123", "", null, null, ""));
        assertTrue(VoiceAlarmPolicy.hasMedicationMarker("", "med_123_followup", null, null, ""));
        assertTrue(VoiceAlarmPolicy.hasMedicationMarker("", "", "123", null, ""));
        assertTrue(VoiceAlarmPolicy.hasMedicationMarker("", "", null, "08:00", ""));
        assertTrue(VoiceAlarmPolicy.hasMedicationMarker("", "", null, null, "medication"));
        assertFalse(VoiceAlarmPolicy.hasMedicationMarker("task_1", "task_1", "", "", "meeting"));
    }

    @Test public void audibleKnownKindsAcceptOnlySupportedCommands() {
        for (String kind : TYPES) {
            String title = "Meditation بعد الدوام";
            assertTrue(kind, VoiceAlarmPolicy.isVoiceEligible(kind, title, false));
            for (String command : COMMANDS) {
                assertTrue(kind, VoiceAlarmPolicy.isVoiceCommandAllowed(kind, title, false, command));
            }
            for (String command : new String[] {null, "", "skip", "cancel"}) {
                assertFalse(kind, VoiceAlarmPolicy.isVoiceCommandAllowed(kind, title, false, command));
            }
        }
    }
}
