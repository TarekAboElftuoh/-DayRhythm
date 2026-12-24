package app.dayrhythm.mobile;

import org.junit.Test;
import static org.junit.Assert.*;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.time.Instant;
import java.time.ZoneId;

public class BatchOneTest {
    @Test public void unattendedTimeoutCannotCloseReplacedOrDismissedAlert() {
        assertTrue(SnoozeStore.current(45, 45));
        assertFalse(SnoozeStore.current(45, 46));
        assertFalse(SnoozeStore.current(45, 0));
        assertFalse(SnoozeStore.current(0, 0));
    }

    @Test public void fullScreenIntentOwnsLaunchEvenWithOverlay() {
        assertFalse(AlarmScreen.direct(true, true, true));
        assertFalse(AlarmScreen.direct(false, false, false));
        assertTrue(AlarmScreen.direct(false, true, false));
        assertTrue(AlarmScreen.direct(false, false, true));
    }

    @Test public void hiddenAlarmChannelFallsBackToTheCard() {
        for (int importance : new int[]{0, 1, 2, 3}) { // off, or lowered below high
            assertFalse(AlarmScreen.systemOpensCard(true, importance));
            assertTrue(AlarmScreen.direct(AlarmScreen.systemOpensCard(true, importance), true, false));
            assertFalse("Android blocks it", AlarmScreen.direct(AlarmScreen.systemOpensCard(true, importance), false, false));
        }
        assertTrue(AlarmScreen.systemOpensCard(true, 4));
        assertFalse(AlarmScreen.systemOpensCard(false, 4));
    }

    @Test public void runtimeResultsNeverConsumeSettingsPrompts() {
        assertNull(AndroidPermissionsHelper.visitedKey(201));
        assertNull(AndroidPermissionsHelper.visitedKey(202));
        assertNotNull(AndroidPermissionsHelper.visitedKey(203));
        assertNotNull(AndroidPermissionsHelper.visitedKey(204));
        assertNotEquals(AndroidPermissionsHelper.visitedKey(203), AndroidPermissionsHelper.visitedKey(204));
    }

    @Test public void permissionTransitionsInvalidateIdenticalBatch() {
        assertTrue(AlarmRegistration.needsRearm(false, false));
        assertTrue(AlarmRegistration.needsRearm(true, true));
        assertFalse(AlarmRegistration.needsRearm(true, false));
        assertFalse(AlarmRegistration.needsRearm(false, true));
    }

    @Test public void westboundPastEpochStillHasFutureWallTime() {
        long old = Instant.parse("2026-01-12T08:00:00Z").toEpochMilli();
        long now = old + 3600000;
        assertTrue(ScheduleZone.move(old, ZoneId.of("Africa/Cairo"), ZoneId.of("UTC")) > now);
    }

    @Test public void exportWaitsForProviderCloseAndPreservesArabic() {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        assertTrue(MainWebViewFactory.Documents.write(() -> bytes, "نسخة"));
        assertEquals("نسخة", bytes.toString(java.nio.charset.StandardCharsets.UTF_8));
        assertFalse(MainWebViewFactory.Documents.write(() -> null, "{}"));
        assertFalse(MainWebViewFactory.Documents.write(() -> new ByteArrayOutputStream() {
            @Override public void close() throws IOException { throw new IOException("no space"); }
        }, "{}"));
    }

    @Test public void defaultChannelCannotReportReadyOrBeUpgradedBehindUsersBack() {
        assertFalse(PermissionStatusJson.headsUp(3));
        assertTrue(PermissionStatusJson.headsUp(4));
        assertFalse(AlarmNotifier.migrate(false, false, 4));
        assertFalse(AlarmNotifier.migrate(true, true, 4));
        assertFalse(AlarmNotifier.migrate(true, false, 3));
        assertTrue(AlarmNotifier.migrate(true, false, 4));
    }

    @Test public void undoUsesOriginalDoseAndDoesNotClearSiblingOrAnotherDate() {
        String ref = "2026-12-23:m_1:08:00";
        assertTrue(MedicationDose.matchesUndo(ref, "med_m_1_2026-12-23_480", null));
        assertTrue(MedicationDose.matchesUndo(ref, "med_m_1_2026-12-23_510", "08:00"));
        assertTrue(MedicationDose.matchesUndo(ref, "med_m_1_0800_2026-12-23_510__followup", "08:00"));
        assertFalse(MedicationDose.matchesUndo(ref, "med_m_1_2026-12-23_510", "09:00"));
        assertFalse(MedicationDose.matchesUndo(ref, "med_m_1_2026-12-24_480", ""));
        assertTrue(MedicationDose.matchesUndo("2026-12-23:m:day", "med_m_2026-12-23_day", null));
    }

    @Test public void widgetTitlesHideMedicine() {
        assertEquals("موعد جرعة", NowPrayersWidgetProvider.displayTitle("medication", "private"));
        assertEquals("walk", NowPrayersWidgetProvider.displayTitle("habit", "walk"));
    }

    @Test public void boundariesUseSnapshotZoneAndRepeatOnShortDay() {
        ZoneId zone = ZoneId.of("Europe/Berlin");
        long previous = Instant.parse("2026-03-28T05:00:00Z").toEpochMilli();
        long now = Instant.parse("2026-03-28T22:59:59Z").toEpochMilli();
        assertEquals(now + 1000, WidgetBoundaryScheduler.midnight(now, zone));
        assertEquals(previous + 23 * 3600000L, WidgetBoundaryScheduler.nextDaily(previous, now, zone));
        assertEquals(previous + 23 * 3600000L, WidgetBoundaryScheduler.nextDaily(previous, previous, zone));
    }

    @Test public void onlySelectedTrialCanCommitOrRollBack() {
        assertTrue(WebOtaExtractor.sameTrial("new", "new", "new"));
        assertFalse(WebOtaExtractor.sameTrial("old", "new", "new"));
        assertFalse(WebOtaExtractor.sameTrial("new", "new", "later"));
        assertFalse(WebOtaExtractor.sameTrial("", "", ""));
    }

    @Test public void missingOtaChunkDoesNotOpenApkAssets() {
        assertNull(SpaAssetLoader.open(null, new java.io.File("absent-release"), "assets/app.js"));
    }

    @Test public void documentPickerRejectsCancelAndPrivateFilePaths() {
        assertTrue(MainWebViewFactory.Documents.usable(-1, "content"));
        assertFalse(MainWebViewFactory.Documents.usable(0, "content"));
        assertFalse(MainWebViewFactory.Documents.usable(-1, "file"));
    }

    @Test public void failedBootRestoresBothPointersAndSuccessKeepsNewRelease() {
        for (boolean ready : new boolean[]{false, true}) {
            var data = new java.util.HashMap<>(java.util.Map.of(
                    WebOtaExtractor.TRIAL, "new", WebOtaExtractor.BOOTING, "new",
                    GitHubUpdater.KEY_OTA_ACTIVE_DIR, "new", GitHubUpdater.KEY_OTA_VERSION, "2",
                    "ota_previous", "old", "ota_previous_ver", "1", "ota_trial_hash", "digest"));
            var pending = new java.util.HashMap<>(data);
            var prefs = (android.content.SharedPreferences) java.lang.reflect.Proxy.newProxyInstance(
                    getClass().getClassLoader(), new Class<?>[]{android.content.SharedPreferences.class,
                            android.content.SharedPreferences.Editor.class}, (proxy, method, args) -> {
                        switch (method.getName()) {
                            case "getString": return data.getOrDefault(args[0], (String) args[1]);
                            case "edit": return proxy;
                            case "remove": pending.remove(args[0]); return proxy;
                            case "putString": pending.put((String) args[0], (String) args[1]); return proxy;
                            case "commit": data.clear(); data.putAll(pending); return true;
                            default: throw new AssertionError(method);
                        }
                    });
            assertTrue(WebOtaExtractor.settle(prefs, "new", ready));
            assertEquals(ready ? "new" : "old", data.get(GitHubUpdater.KEY_OTA_ACTIVE_DIR));
            assertEquals(ready ? "2" : "1", data.get(GitHubUpdater.KEY_OTA_VERSION));
            assertEquals(ready ? null : "digest", data.get("ota_failed"));
            assertFalse(data.containsKey(WebOtaExtractor.BOOTING));
            assertFalse(WebOtaExtractor.settle(prefs, "new", !ready));
        }
    }
}
