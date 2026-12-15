package app.dayrhythm.mobile;

import android.annotation.SuppressLint;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Color;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.FrameLayout;

import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import androidx.webkit.WebViewAssetLoader;

import org.json.JSONObject;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends ComponentActivity {
    public static final String PREFS_NAME = "dayrhythm_mobile_prefs";
    public static final String KEY_REMOTE_WS_URL = "remote_ws_url";
    public static volatile MainActivity activeInstance = null;
    public static volatile boolean isInForeground = false;
    public static final String EXTRA_WIDGET_ACTION = "dayrhythm_widget_action";
    static final String APP_HOST = "gen-lang-client-0625331922.web.app";
    static final String APP_FIREBASE_HOST = "gen-lang-client-0625331922.firebaseapp.com";
    static final String APP_ORIGIN = "https://gen-lang-client-0625331922.web.app/index.html";

    static boolean isTrustedAppOrigin(Uri uri) {
        if (uri == null) return false;
        String scheme = uri.getScheme();
        String host = uri.getHost();
        int port = uri.getPort();
        return "https".equalsIgnoreCase(scheme)
                && APP_HOST.equalsIgnoreCase(host)
                && (port == -1 || port == 443)
                && uri.getUserInfo() == null;
    }

    static boolean isTrustedAppOrigin(String origin) {
        if (origin == null || origin.isEmpty()) return false;
        return isTrustedAppOrigin(Uri.parse(origin));
    }

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private WebView webView;
    private final OnBackPressedCallback webBack = new OnBackPressedCallback(false) {
        @Override public void handleOnBackPressed() { handleBackPress(); }
    };
    private WebViewAssetLoader assetLoader;
    private final BatteryTelemetry battery = new BatteryTelemetry(this);
    private final AmbientLight ambientLight = new AmbientLight(this);
    private final AndroidPermissionsHelper permissions = new AndroidPermissionsHelper(this);
    private final UpdateBannerController updates = new UpdateBannerController(this, executor);
    private final VoiceAndWidgetHandler voice = new VoiceAndWidgetHandler(this, executor, updates);

    private final BroadcastReceiver nativeEventsReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (intent == null || intent.getAction() == null) return;
            String action = intent.getAction();

            if (DayRhythmSyncService.ACTION_UPDATE_AVAILABLE.equals(action)) {
                String tag = intent.getStringExtra(DayRhythmSyncService.EXTRA_UPDATE_TAG);
                String url = intent.getStringExtra(DayRhythmSyncService.EXTRA_UPDATE_URL);
                if (tag != null && url != null && !url.isEmpty()) {
                    updates.showUpdateBanner(tag, url);
                }
            } else if (DayRhythmSyncService.ACTION_WS_SYNC_MESSAGE.equals(action)) {
                String payload = intent.getStringExtra(DayRhythmSyncService.EXTRA_WS_PAYLOAD);
                if (payload != null && webView != null) {
                    webView.evaluateJavascript(
                            "window.dispatchEvent(new CustomEvent('dayrhythm:ws-sync',{detail:" + JSONObject.quote(payload) + "}));",
                            null
                    );
                }
            } else if (DayRhythmSyncService.ACTION_NETWORK_RECOVERED.equals(action)) {
                if (webView != null) {
                    webView.evaluateJavascript(
                            "window.dispatchEvent(new Event('dayrhythm:network-recovered'));",
                            null
                    );
                }
            } else if (ReminderAlarmReceiver.ACTION_PENDING_QUEUE_UPDATED.equals(action)) {
                dispatchPendingQuickActionsToWebView();
            } else if (Intent.ACTION_BATTERY_CHANGED.equals(action)) {
                battery.dispatchBatteryIntentToWebView(intent);
            } else if (AudioManager.RINGER_MODE_CHANGED_ACTION.equals(action)) {
                DayRhythmJsBridge.dispatchRingerModeToWebView(MainActivity.this);
            }
        }
    };

    /**
     * Only pings the page. The page pulls with consumePendingNativeActions() once its listener is attached
     * and its data is loaded, so an early ping (page still booting) loses nothing.
     */
    void dispatchPendingQuickActionsToWebView() {
        if (webView == null) return;
        webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('dayrhythm:native-quick-actions'));", null);
    }

    WebView webView() {
        return webView;
    }

    public void evaluateJavascriptInWebView(String script) {
        if (webView != null && script != null) {
            webView.post(() -> {
                try {
                    webView.evaluateJavascript(script, null);
                } catch (Exception ignored) {
                }
            });
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        activeInstance = this;
        super.onCreate(savedInstanceState);
        ReminderAlarmReceiver.stopRinging();
        setVolumeControlStream(AudioManager.STREAM_ALARM);

        GitHubUpdater.cleanupOldOtaReleases(this);
        assetLoader = SpaAssetLoader.build(this);

        DayRhythmSyncService.startServiceCompat(this);
        UpdateCheckWorker.schedulePeriodicCheck(this);

        permissions.requestEssentialPermissions();
        permissions.promptBatteryWhitelistOnce();
        permissions.promptFullScreenAlertsOnce();

        IntentFilter filter = new IntentFilter();
        filter.addAction(DayRhythmSyncService.ACTION_UPDATE_AVAILABLE);
        filter.addAction(DayRhythmSyncService.ACTION_WS_SYNC_MESSAGE);
        filter.addAction(DayRhythmSyncService.ACTION_NETWORK_RECOVERED);
        filter.addAction(ReminderAlarmReceiver.ACTION_PENDING_QUEUE_UPDATED);
        filter.addAction(Intent.ACTION_BATTERY_CHANGED);
        filter.addAction(AudioManager.RINGER_MODE_CHANGED_ACTION);
        // Not exported: only this app and system broadcasts (battery/ringer) may reach it.
        androidx.core.content.ContextCompat.registerReceiver(this, nativeEventsReceiver, filter,
                androidx.core.content.ContextCompat.RECEIVER_NOT_EXPORTED);

        updates.purgeStaleOtaIfApkUpdated();
        buildWebViewUi();

        getOnBackPressedDispatcher().addCallback(this, webBack);
        updates.handleIncomingUpdateIntent(getIntent());
    }

    @Override
    protected void onPause() {
        isInForeground = false;
        ambientLight.stop();
        DayRhythmJsBridge.applyHighRefreshHint(this, false);
        super.onPause();
        if (webView != null) {
            webView.onPause();
        }
        CookieManager.getInstance().flush();
    }

    @Override
    public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        if (webView != null && (level == TRIM_MEMORY_RUNNING_CRITICAL || level >= TRIM_MEMORY_COMPLETE)) {
            webView.clearCache(false);
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        voice.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String oauthReturn = ConsentTabLauncher.callbackUrl(intent);
        if (oauthReturn != null && webView != null) webView.loadUrl(oauthReturn);
        updates.handleIncomingUpdateIntent(intent);
        voice.handleWidgetIntent(intent, true);
    }

    private void handleBackPress() {
        if (webView == null) { moveTaskToBack(true); return; }
        String js = "(function(){var ev=new CustomEvent('dayrhythm:back-press',{cancelable:true});window.dispatchEvent(ev);return ev.defaultPrevented;})();";
        webView.evaluateJavascript(js, value -> {
            if ("true".equals(value)) return;
            if (webView != null && webView.canGoBack()) webView.goBack();
            else moveTaskToBack(true);
        });
    }

    void setBackRootState(boolean atRoot) {
        webBack.setEnabled(!atRoot);
    }

    @Override
    protected void onDestroy() {
        isInForeground = false;
        if (activeInstance == this) activeInstance = null;
        CookieManager.getInstance().flush();
        try {
            unregisterReceiver(nativeEventsReceiver);
        } catch (Exception ignored) {
        }
        updates.detach();
        executor.shutdownNow();
        super.onDestroy();
    }

    @Override
    protected void onResume() {
        super.onResume();
        isInForeground = true;
        ambientLight.start();
        updates.checkUpdatesOnResume();
        // Silence background native ringtone cleanly without auto-dismissing the in-app alert card.
        ReminderAlarmReceiver.stopRinging();
        if (webView != null) {
            webView.onResume();
            BatteryTelemetry.forcePushStickySnapshot(this);
            ScheduleZone.notifyIfPending(this, webView);
            webView.evaluateJavascript(
                    "window.dispatchEvent(new CustomEvent('dayrhythm:permissions-changed'));"
                            + "window.dispatchEvent(new CustomEvent('dayrhythm:native-quick-actions'));"
                            + "document.dispatchEvent(new Event('visibilitychange'));", null);
        }
        try {
            startService(new Intent(this, DayRhythmSyncService.class).setAction(DayRhythmSyncService.ACTION_RECONNECT_WS));
        } catch (Exception ignored) {
        }
    }

    BatteryTelemetry batteryTelemetry() {
        return battery;
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (webView != null) {
            webView.onResume();
            webView.evaluateJavascript(
                    "window.dispatchEvent(new CustomEvent('dayrhythm:permissions-changed'));",
                    null
            );
        }
    }

    int dp(int value) {
        return Math.round(TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP, value, getResources().getDisplayMetrics()));
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void buildWebViewUi() {
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);

        webView = new WebView(this);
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
        webView.addJavascriptInterface(
                new DayRhythmJsBridge(this, executor, permissions, voice, battery), "DayRhythmNative");
        webView.setWebViewClient(new AppWebViewClient(this, assetLoader, battery));
        webView.setWebChromeClient(new AppWebChromeClient(this, assetLoader, permissions));
        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        updates.attachBanner(root);
        ImeVisibilityHelper.attach(root, () -> webView);
        setContentView(root);
        String widgetAction = VoiceAndWidgetHandler.readWidgetAction(getIntent());
        String oauthReturn = ConsentTabLauncher.callbackUrl(getIntent());
        webView.loadUrl(oauthReturn != null ? oauthReturn
                : widgetAction != null ? APP_ORIGIN + "?action=" + widgetAction : APP_ORIGIN);
    }
}
