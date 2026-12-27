package app.dayrhythm.mobile;

import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import java.security.SecureRandom;
import java.util.Collections;

/**
 * Hands the native bridge only to documents at the exact app origin.
 *
 * addJavascriptInterface reaches every frame of every page and never says which frame is calling. So the
 * only object registered there is this gate, which returns the bridge for a random key. WebView itself
 * gives that key to frames at the app origin and to no others. The page still sees window.DayRhythmNative.
 */
final class NativeBridgeGate {
    static final String BRIDGE = "DayRhythmNative";
    static final String GATE = "DayRhythmNativeGate";
    private final String key;
    private final Object bridge;

    NativeBridgeGate(String key, Object bridge) {
        this.key = key;
        this.bridge = bridge;
    }

    @JavascriptInterface
    public Object open(String candidate) {
        return key.equals(candidate) ? bridge : null;
    }

    /** Call before the first load: the script reaches only documents that start loading afterwards. */
    static void install(WebView web, DayRhythmJsBridge bridge) {
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            String key = newKey();
            web.addJavascriptInterface(new NativeBridgeGate(key, bridge), GATE);
            WebViewCompat.addDocumentStartJavaScript(web, unlockScript(key),
                    Collections.singleton("https://" + MainActivity.APP_HOST));
            return;
        }
        // Old WebView: losing the bridge would silently stop medication alarms. AppWebViewClient still
        // keeps every page except the app and Google sign-in out of the main frame.
        web.addJavascriptInterface(bridge, BRIDGE);
    }

    /** Opened on first use and kept, so every read of window.DayRhythmNative is the same object. */
    static String unlockScript(String key) {
        return "(function(){var b;Object.defineProperty(window,'" + BRIDGE + "',{configurable:true,"
                + "get:function(){var g=window." + GATE + ";if(!b&&g)b=g.open('" + key + "')||undefined;return b;}});})();";
    }

    static String newKey() {
        byte[] bytes = new byte[16];
        new SecureRandom().nextBytes(bytes);
        StringBuilder hex = new StringBuilder();
        for (byte b : bytes) hex.append(String.format(java.util.Locale.ROOT, "%02x", b));
        return hex.toString();
    }
}
