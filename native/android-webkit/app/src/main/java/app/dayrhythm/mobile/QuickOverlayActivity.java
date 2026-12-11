package app.dayrhythm.mobile;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.inputmethod.InputMethodManager;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.TextView;

import org.json.JSONObject;

/**
 * Quick control floating over the home screen. A native glass sheet slides in at once; the web card
 * (?surface=quick) fades over it when it has rendered.
 */
public class QuickOverlayActivity extends Activity implements QuickVoiceInput.Sink, QuickOverlayWeb.Host {
    static final String EXTRA_MODE = "quick_mode";
    private static final int READY_TRIES = 80;

    private final Handler ui = new Handler(Looper.getMainLooper());
    private FrameLayout sheet;
    private TextView status;
    private WebView webView;
    private QuickVoiceInput voice;
    private boolean loading;
    private boolean ready;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        WidgetThemeBinder theme = new WidgetThemeBinder(WidgetStore.isSun(WidgetStore.snapshot(this)));
        FrameLayout root = new FrameLayout(this);
        root.setOnClickListener(v -> dismiss());
        // Everything that follows the Back gesture. Not clickable, so scrim taps reach the root.
        FrameLayout stage = new FrameLayout(this);

        sheet = new FrameLayout(this);
        sheet.setBackgroundResource(theme.card());
        sheet.setClickable(true);
        FrameLayout.LayoutParams sheetAt = new FrameLayout.LayoutParams(-1, dp(232), Gravity.BOTTOM);
        sheetAt.setMargins(dp(12), 0, dp(12), dp(12));
        stage.addView(sheet, sheetAt);

        webView = QuickOverlayWeb.create(this, new QuickOverlayBridge(this), this);
        webView.setVisibility(View.INVISIBLE);
        stage.addView(webView, new FrameLayout.LayoutParams(-1, -1));

        status = new TextView(this);
        status.setBackgroundResource(theme.card());
        status.setTextColor(theme.text);
        status.setPadding(dp(20), dp(12), dp(20), dp(12));
        status.setVisibility(View.GONE);
        FrameLayout.LayoutParams statusAt = new FrameLayout.LayoutParams(-2, -2, Gravity.CENTER_HORIZONTAL);
        statusAt.setMargins(dp(28), dp(96), dp(28), 0);
        stage.addView(status, statusAt);

        root.addView(stage, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        voice = new QuickVoiceInput(this, this);
        QuickOverlayBack.register(this, stage, this::dismiss);
        enter(theme.accent);
        webView.loadUrl(QuickOverlayWeb.URL);
    }

    /** Slide + fade, then one horizon line crossing in reading direction (right to left). */
    private void enter(int accent) {
        sheet.setTranslationY(dp(48));
        sheet.setAlpha(0f);
        sheet.animate().translationY(0f).alpha(1f).setDuration(280).withLayer().start();
        View line = new View(this);
        line.setBackground(new GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT,
                new int[]{0, accent, 0}));
        sheet.addView(line, new FrameLayout.LayoutParams(-1, dp(1), Gravity.TOP));
        sheet.post(() -> {
            line.setTranslationX(sheet.getWidth());
            line.animate().translationX(-sheet.getWidth()).setDuration(560).withLayer()
                    .withEndAction(() -> sheet.removeView(line)).start();
        });
    }

    @Override
    public void onPageLoaded() {
        if (loading) return;
        loading = true;
        awaitCard(READY_TRIES);
    }

    /** The card is a lazy chunk, so it can mount after the page reports finished. */
    private void awaitCard(int tries) {
        if (webView == null) return;
        webView.evaluateJavascript("!!document.querySelector('[role=dialog]')", found -> {
            if (webView == null) return;
            if ("true".equals(found)) reveal();
            else if (tries <= 0) dismiss(); // No card: close rather than leave an untappable blank layer.
            else ui.postDelayed(() -> awaitCard(tries - 1), 100);
        });
    }

    private void reveal() {
        ready = true;
        webView.setAlpha(0f);
        webView.setVisibility(View.VISIBLE);
        webView.animate().alpha(1f).setDuration(160).start();
        sheet.animate().alpha(0f).setDuration(160).withEndAction(() -> sheet.setVisibility(View.GONE)).start();
        applyMode();
    }

    private void applyMode() {
        if (webView == null) return;
        String mode = getIntent().getStringExtra(EXTRA_MODE);
        if ("voice".equals(mode)) {
            startVoice(null);
        } else if ("today".equals(mode)) {
            webView.evaluateJavascript(QuickOverlayWeb.ASK_TODAY, null);
        } else {
            webView.requestFocus();
            webView.evaluateJavascript(QuickOverlayWeb.FOCUS_INPUT, done -> {
                InputMethodManager keyboard = (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE);
                if (keyboard != null && webView != null) keyboard.showSoftInput(webView, 0);
            });
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (ready) applyMode();
    }

    void startVoice(String lang) {
        if (!isFinishing()) voice.start(lang);
    }

    @Override
    public void voiceStatus(String text) {
        status.setText(text);
        status.setVisibility(text.isEmpty() ? View.GONE : View.VISIBLE);
    }

    @Override
    public void voiceResult(String text) {
        voiceStatus("");
        if (webView == null) return;
        webView.evaluateJavascript("window.__onQuickVoiceResult&&window.__onQuickVoiceResult("
                + JSONObject.quote(text) + ")", null);
    }

    void dismiss() { finishAndRemoveTask(); }

    /** The renderer is shared with the main WebView; a dead one must not be touched again. */
    @Override
    public void onRendererGone() {
        releaseWeb();
        dismiss();
    }

    private void releaseWeb() {
        ui.removeCallbacksAndMessages(null);
        ready = false;
        if (webView == null) return;
        WebView dying = webView;
        webView = null;
        ((FrameLayout) dying.getParent()).removeView(dying);
        dying.removeJavascriptInterface("DayRhythmQuick");
        dying.destroy();
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        dismiss();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        if (requestCode == QuickVoiceInput.REQ_PERMISSION) voice.onPermission(grantResults);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == QuickVoiceInput.REQ_INTENT) voice.onIntentResult(resultCode, data);
    }

    @Override
    protected void onDestroy() {
        voice.stop();
        releaseWeb();
        super.onDestroy();
    }

    private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }
}
