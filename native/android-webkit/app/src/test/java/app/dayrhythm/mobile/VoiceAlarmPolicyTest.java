package app.dayrhythm.mobile;

import org.junit.Test;

import static org.junit.Assert.assertEquals;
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
                    "حبة الضغط", "حبتين بنادول", "مضاد حيوي", "قطرة العين", "مرهم", "بخاخ الربو",
                    "مسكن", "شراب الكحة", "روشتة", "التداوي", "antibiotic", "inhaler", "دَواء",
                    "💊", "💉", "🩹", "med", "MEDS", "medicine", "Medication", "treatment", "dose",
                    "pills", "pill", "capsule", "insulin", "vitamin", "tablet", "injection"}) {
                assertBlocked(kind, "موعد " + word + " المساء", false);
            }
        }
        assertBlocked("water", "💊", false);
        assertBlocked("prayer", "After prayer: take MED.", false);
    }

    @Test public void dosageFormsStayManualOnlyInEveryPosition() {
        for (String kind : new String[] {"task", "habit", "event", "calendar", "meeting_event"}) {
            for (String word : new String[] {"أقراص", "قرص", "قرصين", "القرص", "نقط", "النقط", "قطرة", "قطرات",
                    "أقراص الضغط", "نقط العين", "نقطة في العين", "شراب", "شراب السعال", "بخاخ", "لبوس", "تحاميل",
                    "محلول", "كورتيزون", "تطعيم", "لقاح", "نُقَط", "شـراب", "eye drops", "Ear Drops",
                    "nasal spray", "cough syrup", "vaccine", "ointment", "suppository"}) {
                assertBlocked(kind, word, false);
                assertBlocked(kind, "موعد " + word, false);
                assertBlocked(kind, word + " المساء", false);
                assertBlocked(kind, "«" + word + "»: 8", false);
            }
        }
        AlertIdentity task = new AlertIdentity("", "task", "task", "");
        for (String command : new String[] {null, "done", "dismiss", "snooze"}) {
            assertFalse(VoiceAlertGate.allowed(task, "موعد", "قرص بعد الأكل", "", "", false, f -> false, command));
        }
    }

    @Test public void standaloneDrugNamesStayManualOnly() {
        for (String kind : new String[] {"task", "habit", "event", "calendar", "meeting_event"}) {
            for (String name : new String[] {"بنادول", "بانادول", "باراسيتامول", "أوجمنتين", "كونكور", "جلوكوفاج",
                    "أسبيرين", "اسبرين", "بروفين", "كتافلام", "كاتافلام", "فولتارين", "أوميبرازول", "كومتركس",
                    "كونجستال", "إنسولين", "أنسولين", "ليبيتور", "بلافيكس", "بَنادول", "بنـادول"}) {
                for (String title : new String[] {name, "ال" + name, "و" + name, "لل" + name, name + " 500",
                        name + "٥٠٠", "موعد " + name + " المساء", "«" + name + "»: 8"}) {
                    assertBlocked(kind, title, false);
                }
            }
            for (String name : new String[] {"panadol", "Paracetamol", "AUGMENTIN", "concor", "glucophage", "aspirin",
                    "brufen", "ibuprofen", "cataflam", "voltaren", "omeprazole", "comtrex", "congestal", "lipitor",
                    "plavix", "Panadol Extra", "Concor5"}) {
                assertBlocked(kind, name, false);
                assertBlocked(kind, "8 PM: " + name, false);
            }
        }
        AlertIdentity task = new AlertIdentity("", "task", "task", "");
        for (String command : new String[] {null, "done", "dismiss", "snooze"}) {
            assertFalse(VoiceAlertGate.allowed(task, "موعد", "بنادول", "", "", false, f -> false, command));
        }
    }

    @Test public void normalAlertsNearDrugNamesStillAllowVoice() {
        String[][] alerts = {{"water", "اشرب مياه"}, {"water", "وقت المياه 💧"}, {"prayer", "صلاة العصر"},
                {"fajr", "صلاة الفجر"}, {"task", "تذاكر الكونكورد"}, {"task", "Concorde documentary"},
                {"event", "بروفة المسرحية"}, {"task", "تحديث البروفايل"}, {"task", "مذاكرة رياضة"},
                {"habit", "قراءة قرآن"}, {"meeting_event", "اجتماع الفريق"}, {"charge", "اشحن الموبايل"}};
        for (String[] alert : alerts) {
            assertTrue(alert[1], VoiceAlarmPolicy.isVoiceEligible(alert[0], alert[1], false));
            for (String command : COMMANDS) {
                assertTrue(alert[1], VoiceAlarmPolicy.isVoiceCommandAllowed(alert[0], alert[1], false, command));
            }
        }
    }

    @Test public void lookalikeWordsStillAllowVoice() {
        for (String title : new String[] {"نقطة تجمع", "مراجعة النقطة الأولى", "فيلم القرصان", "اشرب مياه",
                "شرب الماء", "انقطاع النت", "raindrops playlist"}) {
            assertTrue(title, VoiceAlarmPolicy.isVoiceEligible("task", title, false));
        }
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

    @Test public void vibrateOnlyFajrRejectsMicAndCommandsEvenWhenPrayerCanRing() {
        AlertIdentity fajr = new AlertIdentity("prayer_fajr", "alarm", "prayer", "");
        AlertIdentity noon = new AlertIdentity("prayer_noon", "alarm", "prayer", "");
        for (String command : new String[] {null, "done", "dismiss", "snooze"}) {
            for (String family : new String[] {"prayer", ""}) {
                assertFalse(VoiceAlertGate.allowed(fajr, "صلاة", null, null, family, false,
                        resolved -> !"prayer".equals(resolved), command));
                assertTrue(VoiceAlertGate.allowed(noon, "صلاة", null, null, family, false,
                        resolved -> !"prayer".equals(resolved), command));
            }
        }
    }

    @Test public void micAndCommandsShareBodyAndMarkerChecks() {
        AlertIdentity task = new AlertIdentity("", "task", "task", "");
        for (String command : new String[] {null, "done", "dismiss", "snooze"}) {
            assertFalse(VoiceAlertGate.allowed(task, "موعد", "حقنة", "", "", false, f -> false, command));
            assertFalse(VoiceAlertGate.allowed(task, "موعد", "", "08:00", "", false, f -> false, command));
            assertFalse(VoiceAlertGate.allowed(task, "موعد", "", "", "", true, f -> false, command));
        }
        assertTrue(VoiceAlarmPolicy.hasMedicationMarker(" Medication_123", "", "", "", ""));
        assertTrue(VoiceAlarmPolicy.hasMedicationMarker("", "", "", "", "med"));
    }

    @Test public void openingOrRecreatingCardDoesNotRestartMicWindow() {
        long fired = 1_000_000L;
        assertEquals(60_000, VoiceAlertGate.remainingMs(fired, fired));
        assertEquals(15_000, VoiceAlertGate.remainingMs(fired, fired + 45_000));
        assertEquals(1, VoiceAlertGate.remainingMs(fired, fired + 59_999));
        assertEquals(0, VoiceAlertGate.remainingMs(fired, fired + 60_000));
        assertEquals(0, VoiceAlertGate.remainingMs(fired, fired + 80_000));
        assertEquals(0, VoiceAlertGate.remainingMs(fired, fired - 1));
        assertEquals(0, VoiceAlertGate.remainingMs(0, 10));
    }
}
