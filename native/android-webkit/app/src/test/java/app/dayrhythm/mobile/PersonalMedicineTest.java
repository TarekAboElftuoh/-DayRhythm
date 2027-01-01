package app.dayrhythm.mobile;

import java.util.List;
import org.junit.Test;
import static org.junit.Assert.*;

public class PersonalMedicineTest {
    private final List<String> names = List.of("Zyrtec 10mg", "أليجرا", "D3");

    @Test public void catchesUnlistedTaskAndCalendarDrugNames() {
        assertTrue(VoiceAlarmPolicy.isVoiceEligible("task", "ZYRTEC", false));
        assertTrue(VoiceAlarmPolicy.matchesPersonalMedicine("ZYRTEC", null, names));
        assertTrue(VoiceAlarmPolicy.matchesPersonalMedicine("موعد", "والـيِجرا", names));
        assertTrue(VoiceAlarmPolicy.matchesPersonalMedicine("Buy D3", "", names));
        assertTrue(VoiceAlarmPolicy.matchesPersonalMedicine("D-3", "", names));
    }

    @Test public void aCommonWordInAMedicineNameDoesNotSilenceOrdinaryAlerts() {
        List<String> worded = List.of("كونكور بعد الفطار", "Zyrtec before bed", "نقط للعين");
        assertFalse(VoiceAlarmPolicy.matchesPersonalMedicine("مشي بعد العصر", "", worded));
        assertFalse(VoiceAlarmPolicy.matchesPersonalMedicine("Call before lunch", "", worded));
        assertFalse(VoiceAlarmPolicy.matchesPersonalMedicine("مراجعة العينات", "", worded));
        assertTrue(VoiceAlarmPolicy.matchesPersonalMedicine("هات الكونكور", "", worded));
        assertTrue(VoiceAlarmPolicy.matchesPersonalMedicine("Buy zyrtec", "", worded));
    }

    @Test public void distinguishesMissingListFromNoMedications() {
        assertTrue(VoiceAlarmPolicy.matchesPersonalMedicine("Review", "", null));
        assertFalse(VoiceAlarmPolicy.matchesPersonalMedicine("Review", "", names));
        assertFalse(VoiceAlarmPolicy.matchesPersonalMedicine("Review", "", List.of()));
    }
}
