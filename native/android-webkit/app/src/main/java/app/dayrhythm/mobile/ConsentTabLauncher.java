package app.dayrhythm.mobile;

import android.content.Intent;
import android.net.Uri;

import androidx.annotation.Nullable;
import androidx.browser.customtabs.CustomTabsIntent;

/**
 * Google's permanent-link consent must not render in an embedded WebView ("browser or app may
 * not be secure"). Consent URLs open in a Chrome Custom Tab (system browser fallback); Google
 * returns to https://APP_HOST/oauth2callback.html, an App Link that MainActivity turns back
 * into the same /index.html?oauth2=1&... URL the callback page would have produced.
 */
final class ConsentTabLauncher {
    static final String CALLBACK_PATH = "/oauth2callback.html";

    private ConsentTabLauncher() {}

    /** True only for the app's own v2 consent request that returns to /oauth2callback.html. */
    static boolean isConsentUrl(@Nullable Uri uri) {
        if (uri == null || !"https".equalsIgnoreCase(uri.getScheme())) return false;
        if (!"accounts.google.com".equalsIgnoreCase(uri.getHost())) return false;
        String path = uri.getPath();
        if (path == null || !path.startsWith("/o/oauth2/v2/auth")) return false;
        String redirect = uri.getQueryParameter("redirect_uri");
        if (redirect == null) return false;
        Uri r = Uri.parse(redirect);
        return MainActivity.isTrustedAppOrigin(r) && CALLBACK_PATH.equals(r.getPath());
    }

    /** Opens the consent page outside the WebView. Returns false if nothing could handle it. */
    static boolean launch(MainActivity activity, Uri uri) {
        try {
            CustomTabsIntent tab = new CustomTabsIntent.Builder().setShowTitle(true).build();
            tab.launchUrl(activity, uri);
            return true;
        } catch (Exception customTabFailed) {
            try {
                activity.startActivity(new Intent(Intent.ACTION_VIEW, uri));
                return true;
            } catch (Exception ignored) {
                return false;
            }
        }
    }

    /** In-app URL for an incoming App Link callback, or null when the intent is not one. */
    @Nullable
    static String callbackUrl(@Nullable Intent intent) {
        if (intent == null || !Intent.ACTION_VIEW.equals(intent.getAction())) return null;
        Uri data = intent.getData();
        if (!MainActivity.isTrustedAppOrigin(data) || !CALLBACK_PATH.equals(data.getPath())) return null;
        String query = data.getEncodedQuery();
        return MainActivity.APP_ORIGIN + "?oauth2=1" + (query == null || query.isEmpty() ? "" : "&" + query);
    }
}
