package app.dayrhythm.mobile;

import org.junit.Test;

import static org.junit.Assert.*;

public class SignInLinksTest {
    private static final String APP = MainActivity.APP_HOST;

    @Test public void onlyTheFirebaseHandlerStartsAPopup() {
        assertTrue(SignInLinks.startsPopup("https", APP, "/__/auth/handler"));
        assertTrue(SignInLinks.startsPopup("https", MainActivity.APP_FIREBASE_HOST, "/__/auth/handler"));
        assertFalse(SignInLinks.startsPopup("http", APP, "/__/auth/handler"));
        assertFalse(SignInLinks.startsPopup("https", APP, "/index.html"));
        assertFalse(SignInLinks.startsPopup("https", APP, null));
        for (String host : new String[]{null, "", "accounts.google.com", "sites.google.com", APP + ".evil.com",
                "evil-" + APP, APP + ":8443", "user@" + APP, "accounts.google.com.evil.com"})
            assertFalse(host, SignInLinks.startsPopup("https", host, "/__/auth/handler"));
    }

    @Test public void mainFrameShowsOnlyTheAppAndGoogleSignIn() {
        assertTrue(SignInLinks.allowedInMainFrame("https", APP));
        assertTrue(SignInLinks.allowedInMainFrame("https", "accounts.google.com"));
        assertFalse(SignInLinks.allowedInMainFrame("http", "accounts.google.com"));
        for (String host : new String[]{null, "", "sites.google.com", "www.google.com", "x.googleusercontent.com",
                "storage.googleapis.com", "accounts.google.com.evil.com", "accounts.google.com:444", "localhost"})
            assertFalse(host, SignInLinks.allowedInMainFrame("https", host));
    }

    @Test public void titleShowsTheRealAddress() {
        assertEquals("تسجيل الدخول · accounts.google.com", SignInLinks.title("https", "accounts.google.com"));
        assertEquals("accounts.google.com.evil.com", SignInLinks.title("https", "Accounts.Google.com.evil.com"));
        assertEquals("http://accounts.google.com", SignInLinks.title("http", "accounts.google.com"));
    }

    @Test public void onlyOrdinaryLinksLeaveTheApp() {
        for (String ok : new String[]{"https", "HTTP", "mailto"}) assertTrue(SignInLinks.opensOutside(ok));
        for (String bad : new String[]{null, "", "intent", "javascript", "file", "content", "data"})
            assertFalse(SignInLinks.opensOutside(bad));
    }
}
