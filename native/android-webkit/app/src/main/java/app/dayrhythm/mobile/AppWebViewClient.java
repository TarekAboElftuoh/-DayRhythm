package app.dayrhythm.mobile;

import android.content.Intent;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.RenderProcessGoneDetail;
import android.view.ViewGroup;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;

import androidx.webkit.WebViewAssetLoader;

/** Main WebView client: local asset interception and external-link handoff. */
final class AppWebViewClient extends WebViewClient {
    private final MainActivity activity;
    private final WebViewAssetLoader assetLoader;
    private final BatteryTelemetry battery;
    private WebMessagePort actionsPort;

    AppWebViewClient(MainActivity activity, WebViewAssetLoader assetLoader, BatteryTelemetry battery) {
        this.activity = activity;
        this.assetLoader = assetLoader;
        this.battery = battery;
        RenderGuard.attach(activity.webView());
    }

    // A transferred port belongs only to the top-level document at the exact app origin.
    private void bindActionsPort(WebView view, String url) {
        Uri page = Uri.parse(url);
        if (!"https".equals(page.getScheme()) || !MainActivity.APP_HOST.equals(page.getAuthority())) return;
        if (actionsPort != null) actionsPort.close();
        WebMessagePort[] ports = view.createWebMessageChannel();
        actionsPort = ports[0];
        actionsPort.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
            @Override public void onMessage(WebMessagePort port, WebMessage message) {
                if (port != actionsPort) return;
                try {
                    org.json.JSONObject data = new org.json.JSONObject(message.getData());
                    if (data.has("timeZone")) QuickActionProcessor.setActiveZone(activity, data.getString("timeZone"));
                    else if ("charge".equals(data.optString("dismiss")))
                        ActiveAlertCloser.dismissMatching(activity, "", "charge", "native_dismiss", 0L);
                    else QuickActionProcessor.acknowledge(activity, data.getString("actionId"));
                } catch (org.json.JSONException | java.time.DateTimeException ignored) { }
            }
        });
        view.evaluateJavascript("window.addEventListener('message',function receive(e){"
                + "if(e.source || e.data!=='dayrhythm:actions-port' || !e.ports[0])return;"
                + "window.removeEventListener('message',receive);window.DayRhythmQuickActions=e.ports[0];"
                + "window.dispatchEvent(new Event('dayrhythm:native-quick-actions'));});", ignored -> {
            if (ports[0] == actionsPort) view.postWebMessage(new WebMessage("dayrhythm:actions-port",
                    new WebMessagePort[]{ports[1]}), Uri.parse("https://" + MainActivity.APP_HOST));
        });
    }

    @Override
    public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
        if (actionsPort != null) { actionsPort.close(); actionsPort = null; }
        if (view.getParent() instanceof ViewGroup) ((ViewGroup) view.getParent()).removeView(view);
        view.destroy();
        if (view == activity.webView() && !activity.isFinishing() && !activity.isDestroyed()) activity.recreate();
        return true;
    }

    @Override
    public void onPageFinished(WebView view, String url) {
        super.onPageFinished(view, url);
        bindActionsPort(view, url);
        if (MainActivity.APP_HOST.equals(Uri.parse(url).getAuthority())) ScheduleZone.notifyIfPending(activity, view);
        activity.dispatchPendingQuickActionsToWebView();
        battery.dispatchBatteryIntentToWebView(null);
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        Uri uri = request.getUrl();
        if (uri != null && "https".equalsIgnoreCase(uri.getScheme())
                && MainActivity.APP_HOST.equalsIgnoreCase(uri.getHost())) {
            String p = uri.getPath();
            if (p == null || !p.startsWith("/__/")) {
                return assetLoader.shouldInterceptRequest(uri);
            }
        }
        return super.shouldInterceptRequest(view, request);
    }

    private static boolean isDomainOrSubdomain(String host, String domain) {
        return host.equals(domain) || host.endsWith("." + domain);
    }

    static boolean isAllowedInAppUri(Uri uri) {
        if (uri == null) return false;
        String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase(java.util.Locale.ROOT) : "";
        String host = uri.getHost() != null ? uri.getHost().toLowerCase(java.util.Locale.ROOT) : "";
        if (host.isEmpty()) return false;
        if (BuildConfig.DEBUG && ("http".equals(scheme) || "https".equals(scheme))
                && (host.equals("localhost") || host.equals("127.0.0.1"))) {
            return true;
        }
        if (!"https".equals(scheme)) return false;
        return host.equals(MainActivity.APP_HOST)
                || host.equals(MainActivity.APP_FIREBASE_HOST)
                || isDomainOrSubdomain(host, "google.com")
                || isDomainOrSubdomain(host, "googleapis.com")
                || isDomainOrSubdomain(host, "googleusercontent.com")
                || isDomainOrSubdomain(host, "gstatic.com");
    }

    @Override
    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        Uri uri = request != null ? request.getUrl() : null;
        // Embedded frames cannot open the bridge (NativeBridgeGate), so they keep the wider Google list.
        if (uri != null && request.isForMainFrame()
                ? SignInLinks.allowedInMainFrame(uri.getScheme(), uri.getEncodedAuthority()) : isAllowedInAppUri(uri)) {
            return false;
        }
        if (uri != null) {
            try {
                activity.startActivity(new Intent(Intent.ACTION_VIEW, uri));
            } catch (Exception ignored) {
            }
        }
        return true;
    }
}
