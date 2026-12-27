package app.dayrhythm.mobile;

import java.util.Locale;

/** Which addresses belong to Google sign-in. An authority match is exact: no port, user info or subdomain. */
final class SignInLinks {
    private static final String GOOGLE = "accounts.google.com";

    private SignInLinks() {
    }

    private static boolean isAppAuthority(String authority) {
        return MainActivity.APP_HOST.equalsIgnoreCase(authority)
                || MainActivity.APP_FIREBASE_HOST.equalsIgnoreCase(authority);
    }

    /** Firebase opens every sign-in popup at its own handler, so any other first address is an ordinary link. */
    static boolean startsPopup(String scheme, String authority, String path) {
        return "https".equalsIgnoreCase(scheme) && isAppAuthority(authority)
                && path != null && path.startsWith("/__/auth/");
    }

    /** Pages the main window may show: the app, and the full-page sign-in it can redirect to. */
    static boolean allowedInMainFrame(String scheme, String authority) {
        return "https".equalsIgnoreCase(scheme) && (isAppAuthority(authority) || GOOGLE.equalsIgnoreCase(authority));
    }

    static boolean opensOutside(String scheme) {
        return "https".equalsIgnoreCase(scheme) || "http".equalsIgnoreCase(scheme) || "mailto".equalsIgnoreCase(scheme);
    }

    /** Popup title: always the real address. Only our own handler and Google are called sign-in. */
    static String title(String scheme, String authority) {
        String shown = authority == null ? "" : authority.toLowerCase(Locale.ROOT);
        if (!"https".equalsIgnoreCase(scheme)) return scheme + "://" + shown;
        return allowedInMainFrame(scheme, authority) ? "تسجيل الدخول · " + shown : shown;
    }
}
