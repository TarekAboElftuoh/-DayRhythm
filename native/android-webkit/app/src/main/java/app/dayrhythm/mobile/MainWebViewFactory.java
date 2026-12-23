package app.dayrhythm.mobile;

import android.annotation.SuppressLint;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.FrameLayout;

import androidx.webkit.WebViewAssetLoader;

final class MainWebViewFactory {
    private MainWebViewFactory() {}

    static boolean isTrustedAppOrigin(Uri uri) {
        if (uri == null) return false;
        String scheme = uri.getScheme();
        String host = uri.getHost();
        int port = uri.getPort();
        return "https".equalsIgnoreCase(scheme)
                && MainActivity.APP_HOST.equalsIgnoreCase(host)
                && (port == -1 || port == 443)
                && uri.getUserInfo() == null;
    }

    @SuppressLint("SetJavaScriptEnabled")
    static WebView install(MainActivity activity, WebViewAssetLoader assetLoader, DayRhythmJsBridge bridge,
                           AndroidPermissionsHelper permissions, BatteryTelemetry battery,
                           UpdateBannerController updates) {
        FrameLayout root = new FrameLayout(activity);
        root.setBackgroundColor(Color.BLACK);

        WebView webView = new WebView(activity);
        webView.setBackgroundColor(Color.BLACK);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setGeolocationEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setSupportMultipleWindows(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        }

        // Remove WebView markers ("; wv" & "Version/4.0") so Google OAuth never rejects with 403 disallowed_useragent
        settings.setUserAgentString(AppWebChromeClient.sanitizeUserAgent(settings.getUserAgentString()));
        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        cm.setAcceptThirdPartyCookies(webView, true);
        webView.addJavascriptInterface(bridge, "DayRhythmNative");
        VoiceAlarmBridge.attach(activity, webView);
        webView.setWebViewClient(new AppWebViewClient(activity, assetLoader, battery));
        webView.setWebChromeClient(new AppWebChromeClient(activity, assetLoader, permissions));
        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        updates.attachBanner(root);
        ImeVisibilityHelper.attach(root, () -> webView);
        activity.setContentView(root);
        return webView;
    }

    static void handleBackPress(WebView webView, Runnable backgroundTask) {
        if (webView == null) { backgroundTask.run(); return; }
        String js = "(function(){var ev=new CustomEvent('dayrhythm:back-press',{cancelable:true});window.dispatchEvent(ev);return ev.defaultPrevented;})();";
        webView.evaluateJavascript(js, value -> {
            if ("true".equals(value)) return;
            if (webView.canGoBack()) webView.goBack();
            else backgroundTask.run();
        });
    }

    static void evaluateJavascript(WebView webView, String script) {
        if (webView != null && script != null) {
            webView.post(() -> {
                try {
                    webView.evaluateJavascript(script, null);
                } catch (Exception ignored) {
                }
            });
        }
    }
}
