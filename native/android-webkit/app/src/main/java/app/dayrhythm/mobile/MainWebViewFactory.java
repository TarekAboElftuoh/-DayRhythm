package app.dayrhythm.mobile;

import android.annotation.SuppressLint;
import android.content.Intent;
import android.webkit.ValueCallback;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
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
        // The saved theme from the first frame: a black window behind the light page flashes on resize and resume.
        AlarmGlassTheme theme = AlarmGlassTheme.load(activity);
        theme.applySystemBars(activity.getWindow());
        activity.getWindow().setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(theme.root));
        root.setBackgroundColor(theme.root);

        WebView webView = new WebView(activity);
        webView.setBackgroundColor(theme.root);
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
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        }

        // Remove WebView markers ("; wv" & "Version/4.0") so Google OAuth never rejects with 403 disallowed_useragent
        settings.setUserAgentString(AppWebChromeClient.sanitizeUserAgent(settings.getUserAgentString()));
        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        cm.setAcceptThirdPartyCookies(webView, true);
        NativeBridgeGate.install(webView, bridge);
        activity.documents.install(webView);
        VoiceAlarmBridge.attach(activity, webView);
        LegacyVoiceprintCleanup.purgeInBackground(activity);
        webView.setWebViewClient(new AppWebViewClient(activity, assetLoader, battery));
        RenderGuard.attach(webView);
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

    /** A finished screen must not leave its page running with the bridge. A dead renderer's view is already gone. */
    static void release(WebView webView) {
        if (webView == null || !(webView.getParent() instanceof ViewGroup parent)) return;
        parent.removeView(webView);
        webView.destroy();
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

    static final class Documents {
        private static final int OPEN = 811, SAVE = 812;
        private final MainActivity activity;
        private ValueCallback<Uri[]> chooser;
        private JavaScriptReplyProxy reply;
        private String payload;

        Documents(MainActivity activity) { this.activity = activity; }

        void install(WebView web) {
            if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)
                    || !WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return;
            var origins = java.util.Collections.singleton("https://" + MainActivity.APP_HOST);
            WebViewCompat.addWebMessageListener(web, "DayRhythmDocuments", origins, (view, msg, origin, main, proxy) -> {
                if (!main || !isTrustedAppOrigin(origin)) return;
                String json;
                String name;
                try {
                    org.json.JSONObject request = new org.json.JSONObject(msg.getData());
                    if (request.has("forget")) {
                        String key = request.getString("forget");
                        new Thread(() -> MedicationDose.forgetFromPage(activity.getApplicationContext(), key),
                                "DayRhythmDoseUndo").start();
                        return;
                    }
                    json = request.getString("text");
                    name = request.getString("name");
                } catch (Exception invalid) { proxy.postMessage("false"); return; }
                if (reply != null || chooser != null || json == null || json.isEmpty()) {
                    proxy.postMessage("false");
                    return;
                }
                reply = proxy;
                payload = json;
                launch(SAVE, name);
            });
            WebViewCompat.addDocumentStartJavaScript(web, """
                    (() => {
                      if (window !== top) return;
                      const descriptor = Object.getOwnPropertyDescriptor(window, 'DayRhythmNative');
                      const port = window.DayRhythmDocuments;
                      if (!descriptor?.get || !port) return;
                      let pending;
                      port.onmessage = event => {
                        const resolve = pending;
                        pending = null;
                        resolve?.(event.data === 'true');
                      };
                      function exportBackupJson(name, json) {
                        if (pending || typeof json !== 'string') return Promise.resolve(false);
                        return new Promise(resolve => {
                          pending = resolve;
                          try { port.postMessage(JSON.stringify({name, text:json})); }
                          catch { pending = null; resolve(false); }
                        });
                      }
                      Object.defineProperty(window, 'DayRhythmNative', {configurable:true, get() {
                        const bridge = descriptor.get();
                        if (bridge && !bridge.exportBackupJson) bridge.exportBackupJson = exportBackupJson;
                        if (bridge && !bridge.forgetMedicationDose) {
                          bridge.forgetMedicationDose = forget => port.postMessage(JSON.stringify({forget}));
                        }
                        return bridge;
                      }});
                    })();
                    """, origins);
        }

        void open(ValueCallback<Uri[]> callback) {
            if (chooser != null || reply != null) { callback.onReceiveValue(null); return; }
            chooser = callback;
            launch(OPEN, "");
        }

        private void launch(int code, String name) {
            Intent picker = new Intent(code == OPEN ? Intent.ACTION_OPEN_DOCUMENT : Intent.ACTION_CREATE_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE).setType("application/json");
            if (code == SAVE) picker.putExtra(Intent.EXTRA_TITLE, name);
            try { activity.startActivityForResult(picker, code); }
            catch (RuntimeException unavailable) { cancel(); }
        }

        void cancel() {
            if (chooser != null) result(OPEN, 0, null);
            if (reply != null) result(SAVE, 0, null);
        }

        boolean result(int code, int status, Intent data) {
            if (code != OPEN && code != SAVE) return false;
            Uri uri = status == MainActivity.RESULT_OK && data != null ? data.getData() : null;
            boolean valid = uri != null && usable(status, uri.getScheme());
            if (code == OPEN && chooser != null) {
                ValueCallback<Uri[]> callback = chooser;
                chooser = null;
                callback.onReceiveValue(valid ? new Uri[]{uri} : null);
            } else if (code == SAVE && reply != null) {
                JavaScriptReplyProxy target = reply;
                String json = payload;
                reply = null;
                payload = null;
                if (!valid) target.postMessage("false");
                else new Thread(() -> {
                    boolean saved = write(() -> activity.getContentResolver().openOutputStream(uri, "wt"), json);
                    activity.runOnUiThread(() -> {
                        if (!activity.isDestroyed()) target.postMessage(Boolean.toString(saved));
                    });
                }, "DayRhythmBackup").start();
            }
            return true;
        }

        static boolean usable(int status, String scheme) {
            return status == MainActivity.RESULT_OK && "content".equals(scheme);
        }

        static boolean write(java.util.concurrent.Callable<java.io.OutputStream> open, String json) {
            try (java.io.OutputStream stream = open.call()) {
                stream.write(json.getBytes(java.nio.charset.StandardCharsets.UTF_8));
            } catch (Exception failure) { return false; }
            return true;
        }
    }
}
