package app.dayrhythm.mobile;

import android.content.Intent;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.webkit.WebViewAssetLoader;

/** Main WebView client: local asset interception and external-link handoff. */
final class AppWebViewClient extends WebViewClient {
    private final MainActivity activity;
    private final WebViewAssetLoader assetLoader;
    private final BatteryTelemetry battery;

    AppWebViewClient(MainActivity activity, WebViewAssetLoader assetLoader, BatteryTelemetry battery) {
        this.activity = activity;
        this.assetLoader = assetLoader;
        this.battery = battery;
    }

    @Override
    public void onPageFinished(WebView view, String url) {
        super.onPageFinished(view, url);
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

    @Override
    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        Uri uri = request.getUrl();
        String host = uri.getHost() != null ? uri.getHost().toLowerCase() : "";
        if (host.equals(MainActivity.APP_HOST)
                || host.equals("localhost")
                || host.equals("127.0.0.1")
                || host.endsWith("google.com")
                || host.endsWith("googleapis.com")
                || host.endsWith("googleusercontent.com")
                || host.endsWith("gstatic.com")
                || host.endsWith("firebaseapp.com")
                || host.endsWith("web.app")) {
            return false;
        }
        try {
            activity.startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (Exception ignored) {
        }
        return true;
    }
}
