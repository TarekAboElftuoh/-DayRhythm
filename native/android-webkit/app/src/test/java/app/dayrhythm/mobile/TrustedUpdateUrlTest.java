package app.dayrhythm.mobile;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class TrustedUpdateUrlTest {
    private static final String ASSET = "/releases/download/v3.0.7/dayrhythm-web-ota.zip";

    private static boolean trusted(String url) {
        return TrustedUpdateUrl.isTrustedReleaseAssetUrl(url, ".zip");
    }

    @Test public void acceptsTheRepoUnderBothOfItsNames() {
        for (String repo : new String[]{"TarekAboElftuoh/DayRhythm", "TarekAboElftuoh/-DayRhythm"}) {
            String url = "https://github.com/" + repo + ASSET;
            assertTrue(repo, trusted(url));
            assertEquals("v3.0.7", TrustedUpdateUrl.extractReleaseTag(url));
            assertTrue(TrustedUpdateUrl.siblingAssetUrl(url, "update-manifest.json").contains(repo));
        }
    }

    @Test public void refusesEveryOtherSource() {
        for (String repo : new String[]{"TarekAboElftuoh/DayRhythm-evil", "TarekAboElftuoh/--DayRhythm",
                "someone/DayRhythm", "someone/-DayRhythm", "x/TarekAboElftuoh/DayRhythm"}) {
            assertFalse(repo, trusted("https://github.com/" + repo + ASSET));
        }
        assertFalse(trusted("http://github.com/TarekAboElftuoh/DayRhythm" + ASSET));
        assertFalse(trusted("https://github.com.evil.test/TarekAboElftuoh/DayRhythm" + ASSET));
        assertFalse(trusted("https://github.com/TarekAboElftuoh/DayRhythm/releases/download/../x.zip"));
        assertFalse(trusted("https://github.com/TarekAboElftuoh/DayRhythm/releases/download/v1.zip"));
    }
}
