package app.dayrhythm.mobile;

import android.app.Dialog;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Message;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.webkit.WebViewAssetLoader;

/** Main WebView chrome client: web permission grants and the Google sign-in popup dialog. */
final class AppWebChromeClient extends WebChromeClient {
    private final MainActivity activity;
    private final WebViewAssetLoader assetLoader;
    private final AndroidPermissionsHelper permissions;

    AppWebChromeClient(MainActivity activity, WebViewAssetLoader assetLoader, AndroidPermissionsHelper permissions) {
        this.activity = activity;
        this.assetLoader = assetLoader;
        this.permissions = permissions;
    }

    /** Remove WebView markers ("; wv" & "Version/4.0") so Google OAuth never rejects with 403 disallowed_useragent. */
    static String sanitizeUserAgent(String rawUa) {
        if (rawUa == null || rawUa.isEmpty()) {
            return "Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
        }
        return rawUa
                .replace("; wv)", ")")
                .replace("; wv;", ";")
                .replaceAll("Version/\\d+\\.\\d+\\s*", "");
    }

    @Override
    public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
        if (!MainActivity.isTrustedAppOrigin(origin)) {
            callback.invoke(origin, false, false);
            return;
        }
        permissions.requestLocationIfMissing();
        callback.invoke(origin, true, true);
    }

    @Override
    public void onPermissionRequest(PermissionRequest request) {
        if (request == null) return;
        if (!MainActivity.isTrustedAppOrigin(request.getOrigin())) {
            request.deny();
            return;
        }
        request.grant(request.getResources());
    }

    @Override
    public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
        WebView popupWebView = new WebView(activity);
        popupWebView.setBackgroundColor(Color.parseColor("#09090B"));
        WebSettings pSettings = popupWebView.getSettings();
        pSettings.setJavaScriptEnabled(true);
        pSettings.setDomStorageEnabled(true);
        pSettings.setDatabaseEnabled(true);
        pSettings.setSupportMultipleWindows(true);
        pSettings.setJavaScriptCanOpenWindowsAutomatically(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            pSettings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        }
        pSettings.setUserAgentString(sanitizeUserAgent(pSettings.getUserAgentString()));

        CookieManager popupCm = CookieManager.getInstance();
        popupCm.setAcceptCookie(true);
        popupCm.setAcceptThirdPartyCookies(popupWebView, true);

        LinearLayout dialogContainer = new LinearLayout(activity);
        dialogContainer.setOrientation(LinearLayout.VERTICAL);
        dialogContainer.setBackgroundColor(Color.parseColor("#09090B"));
        dialogContainer.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        // Compact top bar with close button so the user is never trapped on OAuth screens
        LinearLayout topBar = new LinearLayout(activity);
        topBar.setOrientation(LinearLayout.HORIZONTAL);
        topBar.setGravity(Gravity.CENTER_VERTICAL);
        topBar.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        topBar.setBackgroundColor(Color.parseColor("#0D1117"));
        topBar.setPadding(activity.dp(14), activity.dp(8), activity.dp(14), activity.dp(8));

        TextView titleTv = new TextView(activity);
        titleTv.setText("تسجيل الدخول بحساب Google");
        titleTv.setTextColor(Color.parseColor("#E4E4E7"));
        titleTv.setTextSize(14f);
        topBar.addView(titleTv, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        Dialog dialog = new Dialog(activity, android.R.style.Theme_DeviceDefault_NoActionBar);

        Button closeBtn = new Button(activity);
        closeBtn.setText("إغلاق");
        closeBtn.setAllCaps(false);
        closeBtn.setTextColor(Color.parseColor("#A1A1AA"));
        closeBtn.setBackgroundColor(Color.TRANSPARENT);
        closeBtn.setOnClickListener(v -> dialog.dismiss());
        topBar.addView(closeBtn, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                activity.dp(36)
        ));

        dialogContainer.addView(topBar, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        ));
        dialogContainer.addView(popupWebView, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0,
                1f
        ));

        dialog.setContentView(dialogContainer);
        if (dialog.getWindow() != null) {
            dialog.getWindow().setLayout(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT
            );
        }

        dialog.setOnDismissListener(d -> {
            CookieManager.getInstance().flush();
            try {
                popupWebView.stopLoading();
                popupWebView.destroy();
            } catch (Exception ignored) {
            }
        });

        popupWebView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onCloseWindow(WebView window) {
                CookieManager.getInstance().flush();
                if (dialog.isShowing()) {
                    dialog.dismiss();
                }
            }
        });
        popupWebView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest req) {
                Uri uri = req.getUrl();
                if (uri != null && "https".equalsIgnoreCase(uri.getScheme())
                        && MainActivity.APP_HOST.equalsIgnoreCase(uri.getHost())) {
                    String p = uri.getPath();
                    if (p == null || !p.startsWith("/__/")) {
                        return assetLoader.shouldInterceptRequest(uri);
                    }
                }
                return super.shouldInterceptRequest(v, req);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                return false;
            }
        });

        dialog.show();

        WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
        transport.setWebView(popupWebView);
        resultMsg.sendToTarget();
        return true;
    }
}
