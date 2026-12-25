package app.dayrhythm.mobile;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

/** Doses Android plans by itself once the page's own week has run out. */
public class MedRulePlanTest {
    private static final ZoneId CAIRO = ZoneId.of("Africa/Cairo");
    private static final LocalDate WED = LocalDate.of(2026, 12, 30);
    private static final LocalDate LONG_AGO = WED.minusDays(10);

    private static MedRulePlan.Dose dose(String time, int minute) {
        return new MedRulePlan.Dose(LocalTime.parse(time), "med_{date}_m_" + time, "med_m_{date}_" + minute, "", "", false);
    }

    private static MedRulePlan.Rule rule(boolean active, Set<Integer> days, LocalDate start, LocalDate end,
            LocalDate paused, MedRulePlan.Dose... doses) {
        return new MedRulePlan.Rule("m", "Zyrtec", "💊 Zyrtec", active, days, start, end, paused,
                List.of(doses), List.of(dose("18:30", 1110)));
    }

    private static long at(LocalDate date, String time, ZoneId zone) {
        return date.atTime(LocalTime.parse(time)).atZone(zone).toInstant().toEpochMilli();
    }

    private static List<MedRulePlan.Planned> plan(MedRulePlan.Rule rule, LocalDate covered, long now) {
        return MedRulePlan.plan(List.of(rule), Set.of(), covered, CAIRO, now);
    }

    @Test
    public void dailyDosesCrossMidnightTheWeekAndTheYear() {
        List<MedRulePlan.Planned> doses = plan(rule(true, Set.of(), null, null, null, dose("00:05", 5), dose("23:55", 1435)),
                LONG_AGO, at(WED, "23:50", CAIRO));
        assertEquals(15, doses.size()); // tonight's 23:55, then two a day for seven days
        assertEquals("med_2026-12-30_m_23:55", doses.get(0).id());
        assertEquals("med_2026-12-31_m_00:05", doses.get(1).id());
        assertEquals("med_m_2027-01-06_1435", doses.get(14).key());
        assertEquals(at(WED.plusDays(1), "00:05", CAIRO), doses.get(1).at());
    }

    @Test
    public void weeklyDoseThatJustRangPlansTheNextOneEvenAcrossDst() {
        LocalDate friday = LocalDate.of(2026, 4, 17); // Cairo moves to summer time on 24 April 2026
        MedRulePlan.Rule weekly = rule(true, Set.of(5), null, null, null, dose("09:00", 540));
        List<MedRulePlan.Planned> doses = MedRulePlan.plan(List.of(weekly), Set.of(), friday, CAIRO, at(friday, "09:00", CAIRO));
        assertEquals(1, doses.size());
        assertEquals(at(friday.plusDays(7), "09:00", CAIRO), doses.get(0).at());
    }

    @Test
    public void datesThePagePlannedAreLeftAlone() {
        MedRulePlan.Rule daily = rule(true, Set.of(), null, null, null, dose("09:00", 540));
        long now = at(WED, "08:00", CAIRO);
        assertTrue(plan(daily, WED.plusDays(7), now).isEmpty());
        List<MedRulePlan.Planned> nextDay = plan(daily, WED.plusDays(7), at(WED.plusDays(1), "08:00", CAIRO));
        assertEquals(1, nextDay.size());
        assertEquals("med_2027-01-07_m_09:00", nextDay.get(0).id());
    }

    @Test
    public void inactivePausedAndFinishedCoursesStaySilent() {
        long now = at(WED, "08:00", CAIRO);
        MedRulePlan.Dose nine = dose("09:00", 540);
        assertTrue(plan(rule(false, Set.of(), null, null, null, nine), LONG_AGO, now).isEmpty());
        assertEquals(2, plan(rule(true, Set.of(), null, WED.plusDays(1), null, nine), LONG_AGO, now).size());
        assertEquals(2, plan(rule(true, Set.of(), WED.plusDays(6), null, null, nine), LONG_AGO, now).size());
        assertEquals(3, plan(rule(true, Set.of(), null, null, WED.plusDays(5), nine), LONG_AGO, now).size());
    }

    private static List<MedRulePlan.Planned> gap(MedRulePlan.Rule rule, Set<LocalDate> fasting, Set<String> ahead) {
        return MedRulePlan.afterGap(List.of(rule), fasting, WED.plusDays(7), CAIRO, at(WED, "08:00", CAIRO), ahead);
    }

    @Test
    public void aGapLongerThanAWeekStillArmsTheNextDueDate() {
        MedRulePlan.Dose nine = dose("09:00", 540);
        MedRulePlan.Rule paused = rule(true, Set.of(), null, null, WED.plusDays(20), nine, dose("21:00", 1260));
        List<MedRulePlan.Planned> next = gap(paused, Set.of(), Set.of());
        assertEquals(2, next.size());
        assertEquals("med_" + WED.plusDays(20) + "_m_09:00", next.get(0).id());
        assertTrue(gap(paused, Set.of(), Set.of("m")).isEmpty());

        Set<LocalDate> ramadan = new java.util.HashSet<>();
        for (int day = 0; day < 29; day++) ramadan.add(WED.plusDays(day));
        MedRulePlan.Rule skipped = new MedRulePlan.Rule("m", "", "", true, Set.of(), null, null, null, List.of(nine), List.of());
        assertEquals(at(WED.plusDays(29), "09:00", CAIRO), gap(skipped, ramadan, Set.of()).get(0).at());

        assertTrue(gap(rule(true, Set.of(), null, WED.plusDays(3), null, nine), Set.of(), Set.of()).isEmpty());
        assertTrue(gap(rule(true, Set.of(), WED.plusDays(90), null, null, nine), Set.of(), Set.of()).isEmpty());
    }

    @Test
    public void fastingDatesUseTheShiftedDoses() {
        List<MedRulePlan.Planned> doses = MedRulePlan.plan(List.of(rule(true, Set.of(), null, null, null, dose("12:00", 720))),
                Set.of(WED.plusDays(1)), LONG_AGO, CAIRO, at(WED, "08:00", CAIRO));
        assertEquals(at(WED, "12:00", CAIRO), doses.get(0).at());
        assertEquals(at(WED.plusDays(1), "18:30", CAIRO), doses.get(1).at());
    }

    @Test
    public void cachedDosesAreNeverAddedTwice() {
        MedRulePlan.Rule daily = rule(true, Set.of(), null, null, null, dose("09:00", 540));
        List<MedRulePlan.Planned> planned = plan(daily, LONG_AGO, at(WED, "08:00", CAIRO));
        List<MedRulePlan.Slot> cached = new ArrayList<>();
        cached.add(new MedRulePlan.Slot(planned.get(0).id(), "m", true, planned.get(0).at()));
        cached.add(new MedRulePlan.Slot("med_other_id", "m", true, planned.get(1).at()));
        cached.add(new MedRulePlan.Slot("med_x", "another", true, planned.get(2).at()));
        List<MedRulePlan.Planned> added = MedRulePlan.missing(cached, planned);
        assertEquals(planned.subList(2, 8), added);
        for (MedRulePlan.Planned dose : added) cached.add(new MedRulePlan.Slot(dose.id(), "m", true, dose.at()));
        assertTrue(MedRulePlan.missing(cached, planned).isEmpty());
    }

    @Test
    public void twoDosesMovedToOneMinuteBothRing() {
        MedRulePlan.Rule both = rule(true, Set.of(3), null, null, null, dose("09:00", 540),
                new MedRulePlan.Dose(LocalTime.of(9, 0), "med_{date}_m_09:00_14:00", "k", "", "", false));
        List<MedRulePlan.Planned> planned = plan(both, WED.minusDays(1), at(WED, "08:00", CAIRO));
        assertEquals(4, planned.size()); // this Wednesday and the next
        assertEquals(4, MedRulePlan.missing(List.of(), planned).size());
    }

    @Test
    public void theCapDropsOtherAlarmsBeforeDosesAndKeepsAFiredSibling() {
        long now = at(WED, "12:00", CAIRO);
        List<MedRulePlan.Slot> slots = List.of(
                new MedRulePlan.Slot("water_1", "", false, now + 1),
                new MedRulePlan.Slot("med_next", "m", true, now + 9_000_000),
                new MedRulePlan.Slot("med_fired", "m", true, now - 60_000),
                new MedRulePlan.Slot("med_old", "m", true, now - 3L * 86_400_000),
                new MedRulePlan.Slot("water_ringing", "", false, now - 30_000),
                new MedRulePlan.Slot("water_done", "", false, now - 9_000_000));
        assertEquals(Set.of(1, 2), MedRulePlan.keep(slots, now, 2));
        assertEquals(Set.of(1, 2, 4), MedRulePlan.keep(slots, now, 3));
        assertEquals(Set.of(0, 1, 2, 4, 5), MedRulePlan.keep(slots, now, 120));
    }

    @Test
    public void aBatchCoversItsWeekUnlessItWasCut() {
        assertEquals(WED.plusDays(7), MedRulePlan.covered(WED, WED.plusDays(2), false));
        assertEquals(WED.plusDays(1), MedRulePlan.covered(WED, WED.plusDays(2), true));
        assertEquals(WED.plusDays(2), MedRulePlan.covered(null, WED.plusDays(2), false));
        assertNull(MedRulePlan.covered(null, null, false));
    }

    @Test
    public void wallClockFollowsThePhoneOnlyAfterItMoves() {
        ZoneId riyadh = ZoneId.of("Asia/Riyadh");
        assertEquals(CAIRO, MedRulePlan.zone(CAIRO, riyadh, riyadh));
        assertEquals(riyadh, MedRulePlan.zone(CAIRO, CAIRO, riyadh));
    }

    @Test
    public void renewedDosesNeverAcceptVoice() {
        MedRulePlan.Planned dose = plan(rule(true, Set.of(), null, null, null, dose("09:00", 540)), LONG_AGO,
                at(WED, "08:00", CAIRO)).get(0);
        for (String command : new String[] {null, "done", "snooze", "dismiss"}) {
            assertFalse(VoiceAlertGate.allowed(new AlertIdentity(dose.key(), dose.id(), "medication", dose.medId()),
                    dose.title(), dose.body(), dose.doseTime24(), "medication", false, family -> false, command));
        }
        // Even with its kind and medicine lost, the id alone still marks it.
        assertTrue(VoiceAlarmPolicy.hasMedicationMarker(dose.id(), "", "", "", ""));
        assertTrue(VoiceAlarmPolicy.hasMedicationMarker("", dose.key(), "", "", ""));
    }
}
