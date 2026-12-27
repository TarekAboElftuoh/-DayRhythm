package app.dayrhythm.mobile;

import android.webkit.WebView;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import androidx.webkit.WebViewRenderProcess;
import androidx.webkit.WebViewRenderProcessClient;

/** Terminates a frozen renderer so each client's onRenderProcessGone recovery path runs. */
final class RenderGuard {
    private RenderGuard() {
    }

    static void attach(@Nullable WebView webView) {
        if (webView == null || !WebViewFeature.isFeatureSupported(WebViewFeature.WEB_VIEW_RENDERER_CLIENT_BASIC_USAGE)) return;
        WebViewCompat.setWebViewRenderProcessClient(webView, new WebViewRenderProcessClient() {
            @Override
            public void onRenderProcessUnresponsive(@NonNull WebView view, @Nullable WebViewRenderProcess renderer) {
                if (renderer != null) renderer.terminate();
            }

            @Override
            public void onRenderProcessResponsive(@NonNull WebView view, @Nullable WebViewRenderProcess renderer) {
            }
        });
    }
}
