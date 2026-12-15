package app.dayrhythm.mobile;

import android.content.Context;
import android.graphics.Color;
import android.net.Uri;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.webkit.WebViewAssetLoader;

/** The overlay's transparent WebView on the app origin, so it shares localStorage (and the Gemini key). */
final class QuickOverlayWeb {
    static final String URL = "https://" + MainActivity.APP_HOST + "/?surface=quick";

    // The page paints a black body: clear it. A tap on the full-height wrapper around the card dismisses.
    private static final String PREPARE = "(function(){if(window.__quickPrepared)return;window.__quickPrepared=true;"
            + "var s=document.createElement('style');"
            + "s.textContent='html,html body,#root{background:transparent!important}';document.head.appendChild(s);"
            + "document.addEventListener('click',function(e){var p=e.target&&e.target.parentElement;"
            + "if(p&&p.id==='root')window.DayRhythmQuick.dismiss();});})()";

    static final String FOCUS_INPUT = "(function(){var i=document.querySelector('[role=dialog] input');"
            + "if(i){i.blur();i.focus();}})()";
    // The page has no launch-mode hook, so "today" presses its own "ask about today" button.
    static final String ASK_TODAY = "(function(){var b=[].find.call(document.querySelectorAll('[role=dialog] button'),"
            + "function(x){return x.textContent.indexOf('اسأل عن يومي')>=0});if(b)b.click();})()";

    interface Host {
        void onPageLoaded();

        void onRendererGone();
    }

    private QuickOverlayWeb() {
    }

    static WebView create(Context context, QuickOverlayBridge bridge, Host host) {
        WebView webView = new WebView(context);
        webView.setBackgroundColor(Color.TRANSPARENT);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        webView.addJavascriptInterface(bridge, "DayRhythmQuick");
        WebViewAssetLoader loader = SpaAssetLoader.build(context);
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if ("https".equalsIgnoreCase(uri.getScheme()) && MainActivity.APP_HOST.equalsIgnoreCase(uri.getHost())) {
                    return loader.shouldInterceptRequest(uri);
                }
                return super.shouldInterceptRequest(view, request);
            }

            /** The bridge is for our page only: the overlay never navigates anywhere else. */
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                view.evaluateJavascript(PREPARE, ignored -> host.onPageLoaded());
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                host.onRendererGone();
                return true;
            }
        });
        RenderGuard.attach(webView);
        return webView;
    }
}
