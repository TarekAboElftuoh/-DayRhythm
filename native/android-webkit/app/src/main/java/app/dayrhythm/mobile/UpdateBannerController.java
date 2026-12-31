package app.dayrhythm.mobile;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import java.util.concurrent.ExecutorService;

/** Native auto-update banner plus the Web OTA / APK download flows behind it. */
final class UpdateBannerController {
    private static String autoApkAttemptedTag = "";
    private static final long INTENT_RECHECK_GAP_MS = 15_000L;
    private final MainActivity activity;
    private final ExecutorService executor;
    private final UpdateCheckGate checkGate = new UpdateCheckGate();
    private long lastIntentRecheckMs = -INTENT_RECHECK_GAP_MS;
    private LinearLayout updateBar;
    private TextView updateBarText;
    private String pendingUpdateTag = "", pendingUpdateUrl = "", pendingOtaZipUrl = "";

    UpdateBannerController(MainActivity activity, ExecutorService executor) {
        this.activity = activity;
        this.executor = executor;
    }

    /** Floating sleek Arabic Auto-Update Banner (hidden until GitHub has a newer release). */
    void attachBanner(FrameLayout root) {
        updateBar = new LinearLayout(activity);
        updateBar.setOrientation(LinearLayout.HORIZONTAL);
        updateBar.setGravity(Gravity.CENTER_VERTICAL);
        updateBar.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        updateBar.setPadding(activity.dp(14), activity.dp(10), activity.dp(14), activity.dp(10));
        GradientDrawable barBg = new GradientDrawable();
        barBg.setColor(Color.parseColor("#06281E"));
        barBg.setStroke(activity.dp(1), Color.parseColor("#10B981"));
        barBg.setCornerRadius(activity.dp(14));
        updateBar.setBackground(barBg);
        updateBar.setVisibility(View.GONE);

        updateBarText = new TextView(activity);
        updateBarText.setTextColor(Color.parseColor("#ECFDF5"));
        updateBarText.setTextSize(13f);
        updateBar.addView(updateBarText, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        Button installBtn = new Button(activity);
        installBtn.setText("تثبيت");
        installBtn.setAllCaps(false);
        installBtn.setTextColor(Color.parseColor("#022C22"));
        GradientDrawable btnBg = new GradientDrawable();
        btnBg.setColor(Color.parseColor("#10B981"));
        btnBg.setCornerRadius(activity.dp(10));
        installBtn.setBackground(btnBg);
        installBtn.setOnClickListener(v -> startPendingUpdateDownload());
        LinearLayout.LayoutParams btnLp = new LinearLayout.LayoutParams(activity.dp(76), activity.dp(36));
        btnLp.setMarginStart(activity.dp(8));
        updateBar.addView(installBtn, btnLp);

        FrameLayout.LayoutParams barLp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP);
        barLp.setMargins(activity.dp(12), activity.dp(42), activity.dp(12), 0);
        root.addView(updateBar, barLp);

        ApkSelfUpdater.setListener(new ApkSelfUpdater.Listener() {
            @Override public void onProgress(int percent) { showApkProgress(percent); }
            @Override public void onFinished(boolean ok, String message) {
                if (ok && (ApkSelfUpdater.isAwaitingPermission() || ApkSelfUpdater.isDeferred())) {
                    showUpdateBanner(pendingUpdateTag, pendingUpdateUrl, "");
                } else if (ok) {
                    if (updateBarText != null) updateBarText.setText("جاري تثبيت التحديث...");
                } else {
                    hideBanner();
                    Toast.makeText(activity, message, Toast.LENGTH_LONG).show();
                }
            }
        });
        if (ApkSelfUpdater.isRunning()) showApkProgress(ApkSelfUpdater.lastPercent());
        root.getViewTreeObserver().addOnWindowFocusChangeListener(focused -> {
            if (focused) ApkSelfUpdater.installPending(activity);
        });
    }

    void detach() { ApkSelfUpdater.setListener(null); }

    private void showApkProgress(int percent) {
        if (updateBar == null || updateBarText == null) return;
        updateBarText.setText(percent >= 0 ? "جاري تنزيل التحديث... " + percent + "%" : "جاري تنزيل التحديث...");
        updateBar.setVisibility(View.VISIBLE);
    }

    void hideBanner() { if (updateBar != null) updateBar.setVisibility(View.GONE); }

    /** Drops the HTTP cache and reloads with a cache-busting query such as "?ota=". */
    void reloadFreshBundle(String query) {
        WebView webView = activity.webView();
        if (webView == null) return;
        webView.clearCache(true);
        webView.loadUrl(MainActivity.APP_ORIGIN + query + System.currentTimeMillis());
    }

    void purgeStaleOtaIfApkUpdated() {
        try {
            SharedPreferences prefs = activity.getSharedPreferences(MainActivity.PREFS_NAME, Context.MODE_PRIVATE);
            String otaVer = prefs.getString(GitHubUpdater.KEY_OTA_VERSION, "");
            if (otaVer != null && !otaVer.trim().isEmpty() && !GitHubUpdater.isVersionNewer(otaVer, BuildConfig.VERSION_NAME)) {
                prefs.edit().remove(GitHubUpdater.KEY_OTA_VERSION).remove(GitHubUpdater.KEY_OTA_ACTIVE_DIR).apply();
                GitHubUpdater.cleanupOldOtaReleases(activity);
            }
        } catch (Exception ignored) { }
    }

    /** Ignores URL/tag extras on exported intents; re-checks GitHub and only shows the banner. */
    void handleIncomingUpdateIntent(Intent intent) {
        if (intent == null || !intent.getBooleanExtra("trigger_update", false)) return;
        intent.removeExtra("trigger_update");
        intent.removeExtra(DayRhythmSyncService.EXTRA_UPDATE_URL);
        intent.removeExtra(DayRhythmSyncService.EXTRA_UPDATE_TAG);
        long now = android.os.SystemClock.elapsedRealtime();
        if (now - lastIntentRecheckMs < INTENT_RECHECK_GAP_MS) return;
        lastIntentRecheckMs = now;
        executor.execute(() -> {
            GitHubUpdater.UpdateInfo info = GitHubUpdater.checkLatestRelease(activity);
            if (info == null || (!info.hasUpdate && !info.apkNeeded)) return;
            String apkUrl = info.apkNeeded ? info.apkDownloadUrl : "";
            String otaUrl = info.apkNeeded ? "" : info.webOtaZipUrl;
            activity.runOnUiThread(() -> showUpdateBanner(info.latestTag, apkUrl, otaUrl));
        });
    }

    /** Called on every resume, which includes the one right after launch. */
    void checkUpdatesOnResume() {
        if (!checkGate.tryEnter(android.os.SystemClock.elapsedRealtime())) return;
        executor.execute(() -> {
            GitHubUpdater.UpdateInfo info = GitHubUpdater.checkLatestRelease(activity);
            if (info == null) return;
            if (info.apkNeeded) {
                activity.runOnUiThread(() -> autoDownloadApk(info.latestTag, info.apkDownloadUrl));
                return;
            }
            // One waiting web update is enough: a newer one is fetched after the next launch.
            if (!info.hasUpdate || WebOtaExtractor.isStaged(activity)) return;
            if (info.webOtaZipUrl != null && !info.webOtaZipUrl.isEmpty()
                    && GitHubUpdater.downloadAndApplyWebOta(activity, info.webOtaZipUrl, info.latestTag)) {
                activity.runOnUiThread(() -> {
                    hideBanner();
                    // Never reload under the user: the page keeps its own bundle until the app starts again.
                    Toast.makeText(activity, "التحديث جاهز، هيشتغل لما تقفل التطبيق وتفتحه", Toast.LENGTH_LONG).show();
                });
                return;
            }
            activity.runOnUiThread(() -> showUpdateBanner(info.latestTag, "", info.webOtaZipUrl));
        });
    }

    private void autoDownloadApk(String tag, String apkUrl) {
        showUpdateBanner(tag, apkUrl, "");
        if (!tag.equals(autoApkAttemptedTag)) {
            autoApkAttemptedTag = tag;
            ApkSelfUpdater.start(activity, apkUrl);
        }
        if (ApkSelfUpdater.isRunning()) showApkProgress(ApkSelfUpdater.lastPercent());
    }

    void showUpdateBanner(String tag, String url) {
        boolean zip = url != null && url.toLowerCase(java.util.Locale.US).endsWith(".zip");
        showUpdateBanner(tag, zip ? "" : url, zip ? url : "");
    }

    private void showUpdateBanner(String tag, String apkUrl, String otaZipUrl) {
        String safeApk = TrustedUpdateUrl.isTrustedReleaseAssetUrl(apkUrl, ".apk") ? apkUrl.trim() : "";
        String safeOta = TrustedUpdateUrl.isTrustedReleaseAssetUrl(otaZipUrl, ".zip") ? otaZipUrl.trim() : "";
        if (safeApk.isEmpty() && safeOta.isEmpty()) return;
        pendingUpdateTag = tag != null ? tag : "";
        pendingUpdateUrl = safeApk;
        pendingOtaZipUrl = safeOta;
        if (updateBarText != null) {
            updateBarText.setText(ApkSelfUpdater.isAwaitingPermission()
                    ? "التحديث جاهز — اضغط «تثبيت» واسمح بتثبيت التطبيقات"
                    : ApkSelfUpdater.isDeferred() ? "التحديث جاهز — سيُثبَّت بعد انتهاء التنبيه القريب"
                    : !pendingOtaZipUrl.isEmpty()
                    ? "🚀 تحديث فوري جاهز (" + pendingUpdateTag + ") — بدون APK"
                    : "🚀 يتوفر إصدار جديد لإيقاع اليوم (" + pendingUpdateTag + ")");
        }
        if (updateBar != null) updateBar.setVisibility(View.VISIBLE);
    }

    private void startPendingUpdateDownload() {
        if (pendingOtaZipUrl != null && !pendingOtaZipUrl.isEmpty()) {
            if (WebOtaExtractor.isStaged(activity)) { hideBanner(); reloadFreshBundle("?ota="); return; }
            final String zipUrl = pendingOtaZipUrl;
            final String tag = pendingUpdateTag;
            Toast.makeText(activity, "جاري تطبيق التحديث الفوري " + tag + "...", Toast.LENGTH_SHORT).show();
            executor.execute(() -> {
                boolean ok = GitHubUpdater.downloadAndApplyWebOta(activity, zipUrl, tag);
                activity.runOnUiThread(() -> {
                    if (ok) {
                        hideBanner();
                        Toast.makeText(activity, "تم التحديث بنجاح إلى " + tag + " ✓", Toast.LENGTH_LONG).show();
                        reloadFreshBundle("?ota=");
                    } else if (pendingUpdateUrl != null && !pendingUpdateUrl.isEmpty()) {
                        startApkFallbackDownload();
                    } else {
                        Toast.makeText(activity, "تعذر تنزيل التحديث الفوري — حاول مرة أخرى", Toast.LENGTH_LONG).show();
                    }
                });
            });
            return;
        }
        startApkFallbackDownload();
    }

    /** Replaces whatever is pending with this APK and downloads it. UI thread. */
    void downloadApk(String tag, String apkUrl) {
        if (!TrustedUpdateUrl.isTrustedReleaseAssetUrl(apkUrl, ".apk")) return;
        pendingUpdateTag = tag != null ? tag : "";
        pendingUpdateUrl = apkUrl.trim();
        pendingOtaZipUrl = "";
        startApkFallbackDownload();
    }

    private void startApkFallbackDownload() {
        if (ApkSelfUpdater.isAwaitingPermission() || ApkSelfUpdater.isDeferred()) {
            if (!ApkSelfUpdater.installPending(activity)) ApkSelfUpdater.openPermissionSettings(activity);
            return;
        }
        if (pendingUpdateUrl == null || pendingUpdateUrl.isEmpty()) return;
        ApkSelfUpdater.start(activity, pendingUpdateUrl);
        showApkProgress(0);
    }
}
