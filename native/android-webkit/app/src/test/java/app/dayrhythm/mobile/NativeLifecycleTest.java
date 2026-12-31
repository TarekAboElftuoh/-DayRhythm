package app.dayrhythm.mobile;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class NativeLifecycleTest {
    @Test
    public void aDownloadedWebUpdateWaitsOnlyUntilAPageStartsOnIt() {
        java.util.Map<String, String> data = new java.util.HashMap<>();
        var prefs = (android.content.SharedPreferences) java.lang.reflect.Proxy.newProxyInstance(
                getClass().getClassLoader(), new Class<?>[]{android.content.SharedPreferences.class},
                (proxy, method, args) -> data.getOrDefault((String) args[0], (String) args[1]));
        assertFalse(WebOtaExtractor.isStaged(prefs)); // nothing downloaded
        data.put(WebOtaExtractor.TRIAL, "new");
        data.put(GitHubUpdater.KEY_OTA_ACTIVE_DIR, "new");
        assertTrue(WebOtaExtractor.isStaged(prefs));
        data.put(WebOtaExtractor.BOOTING, "new");
        assertFalse(WebOtaExtractor.isStaged(prefs)); // the launch picked it up
    }

    @Test
    public void refreshHintUsesTheTopRateOfTheCurrentResolutionOnly() {
        float[][] modes = {{1264, 2780, 60}, {1264, 2780, 120}, {1080, 2376, 144}, {1264, 2780, 90}};
        assertEquals(120f, RefreshRateHint.highest(1264, 2780, modes), 0f);
        assertEquals(0f, RefreshRateHint.highest(720, 1600, modes), 0f);
    }

    @Test
    public void rendererIsKilledOnlyAfterASustainedHang() {
        RenderGuard.Hang hang = new RenderGuard.Hang();
        assertFalse(hang.lasted(1_000L));
        assertFalse(hang.lasted(6_000L));
        assertTrue(hang.lasted(11_000L));

        hang.clear(); // the page answered again
        assertFalse(hang.lasted(12_000L));
        assertFalse(hang.lasted(120_000L)); // an old report is not part of this hang
    }
}
