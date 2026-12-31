package app.dayrhythm.mobile;

import org.junit.Test;

import static org.junit.Assert.*;

public class SnoozeCancelTest {
    private static final String DOSE = "med_m1_2026-12-31_600";

    @Test public void aDoseTakenInTheAppCancelsItsSnooze() {
        assertTrue(SnoozeStore.names(DOSE, DOSE, "medication", ""));
        assertTrue(SnoozeStore.names("2026-12-31:m1:10:00", DOSE, "medication", ""));
        assertTrue(SnoozeStore.names("2026-12-31:m1:10:00", DOSE + "__followup", "medication", "10:00"));
    }

    @Test public void otherDosesDaysAndMedicinesKeepTheirs() {
        assertFalse(SnoozeStore.names("2026-12-31:m1:22:00", DOSE, "medication", "10:00"));
        assertFalse(SnoozeStore.names("2026-12-30:m1:10:00", DOSE, "medication", ""));
        assertFalse(SnoozeStore.names("2026-12-31:m2:10:00", DOSE, "medication", ""));
        assertFalse(SnoozeStore.names("2026-12-31:m1:10:00", "water_3_2026-12-31_600", "water", ""));
        assertFalse(SnoozeStore.names("", DOSE, "medication", ""));
        assertFalse(SnoozeStore.names("x", "", "medication", ""));
    }
}
