package app.dayrhythm.mobile;

import android.os.SystemClock;
import android.webkit.WebView;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import androidx.webkit.WebViewRenderProcess;
import androidx.webkit.WebViewRenderProcessClient;

/** Terminates a renderer that stays frozen, so each client's onRenderProcessGone recovery path runs. */
final class RenderGuard {
    private RenderGuard() {
    }

    /** The system repeats the callback every 5 s or more. A slow cold start reports once and recovers. */
    static final class Hang {
        static final long LIMIT_MS = 10_000L;
        private static final long STREAK_GAP_MS = 30_000L;
        private long since = -1L;
        private long last;

        boolean lasted(long nowMs) {
            if (since < 0L || nowMs - last > STREAK_GAP_MS) since = nowMs;
            last = nowMs;
            return nowMs - since >= LIMIT_MS;
        }

        void clear() {
            since = -1L;
        }
    }

    static void attach(@Nullable WebView webView) {
        if (webView == null || !WebViewFeature.isFeatureSupported(WebViewFeature.WEB_VIEW_RENDERER_CLIENT_BASIC_USAGE)) return;
        WebViewCompat.setWebViewRenderProcessClient(webView, new WebViewRenderProcessClient() {
            private final Hang hang = new Hang();

            @Override
            public void onRenderProcessUnresponsive(@NonNull WebView view, @Nullable WebViewRenderProcess renderer) {
                // A page nobody sees is paused, not frozen. Real time, so a sleep between two reports ends the streak.
                if (!view.isShown()) {
                    hang.clear();
                    return;
                }
                if (renderer == null || !hang.lasted(SystemClock.elapsedRealtime())) return;
                hang.clear();
                renderer.terminate();
            }

            @Override
            public void onRenderProcessResponsive(@NonNull WebView view, @Nullable WebViewRenderProcess renderer) {
                hang.clear();
            }
        });
    }
}
