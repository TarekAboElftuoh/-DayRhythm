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
    /** Process-wide: one automatic download per release, so a cancelled install never loops. */
    private static String autoApkAttemptedTag = "";
    private final MainActivity activity;
    private final ExecutorService executor;
    private final UpdateCheckGate checkGate = new UpdateCheckGate();
    private LinearLayout updateBar;
    private TextView updateBarText;
    private String pendingUpdateTag = "";
    private String pendingUpdateUrl = "";
    private String pendingOtaZipUrl = "";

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
        LinearLayout.LayoutParams txtLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        updateBar.addView(updateBarText, txtLp);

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
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.TOP
        );
        barLp.setMargins(activity.dp(12), activity.dp(42), activity.dp(12), 0);
        root.addView(updateBar, barLp);

        // The download outlives the Activity; re-attach to it after recreation.
        ApkSelfUpdater.setListener(new ApkSelfUpdater.Listener() {
            @Override
            public void onProgress(int percent) {
                showApkProgress(percent);
            }

            @Override
            public void onFinished(boolean ok, String message) {
                if (ok && ApkSelfUpdater.isAwaitingPermission()) {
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
        // Returning from the unknown-sources screen regains window focus: install without another tap.
        root.getViewTreeObserver().addOnWindowFocusChangeListener(focused -> {
            if (focused) ApkSelfUpdater.installPending(activity);
        });
    }

    void detach() {
        ApkSelfUpdater.setListener(null);
    }

    private void showApkProgress(int percent) {
        if (updateBar == null || updateBarText == null) return;
        updateBarText.setText(percent >= 0 ? "جاري تنزيل التحديث... " + percent + "%" : "جاري تنزيل التحديث...");
        updateBar.setVisibility(View.VISIBLE);
    }

    void hideBanner() {
        if (updateBar != null) updateBar.setVisibility(View.GONE);
    }

    /** Drops the HTTP cache and reloads with a cache-busting query such as "?ota=". */
    void reloadFreshBundle(String query) {
        WebView webView = activity.webView();
        if (webView != null) {
            webView.clearCache(true);
            webView.loadUrl(MainActivity.APP_ORIGIN + query + System.currentTimeMillis());
        }
    }

    void purgeStaleOtaIfApkUpdated() {
        try {
            SharedPreferences prefs = activity.getSharedPreferences(MainActivity.PREFS_NAME, Context.MODE_PRIVATE);
            String otaVer = prefs.getString(GitHubUpdater.KEY_OTA_VERSION, "");
            String baseVer = BuildConfig.VERSION_NAME;
            if (otaVer != null && !otaVer.trim().isEmpty() && !GitHubUpdater.isVersionNewer(otaVer, baseVer)) {
                prefs.edit().remove(GitHubUpdater.KEY_OTA_VERSION).remove(GitHubUpdater.KEY_OTA_ACTIVE_DIR).apply();
                GitHubUpdater.cleanupOldOtaReleases(activity);
            }
        } catch (Exception ignored) {
        }
    }

    void handleIncomingUpdateIntent(Intent intent) {
        if (intent == null || !intent.getBooleanExtra("trigger_update", false)) return;
        String tag = intent.getStringExtra(DayRhythmSyncService.EXTRA_UPDATE_TAG);
        String url = intent.getStringExtra(DayRhythmSyncService.EXTRA_UPDATE_URL);
        if (tag != null && url != null && !url.isEmpty()) {
            showUpdateBanner(tag, url);
            startPendingUpdateDownload();
        }
    }

    /** Called on every resume, which includes the one right after launch. */
    void checkUpdatesOnResume() {
        if (!checkGate.tryEnter(android.os.SystemClock.elapsedRealtime())) return;
        executor.execute(() -> {
            GitHubUpdater.UpdateInfo info = GitHubUpdater.checkLatestRelease(activity);
            if (info == null) return;
            // Native code changed: never put a newer web bundle on top of the stale Java bridge.
            if (info.apkNeeded) {
                activity.runOnUiThread(() -> autoDownloadApk(info.latestTag, info.apkDownloadUrl));
                return;
            }
            if (!info.hasUpdate) return;
            // Automatic Silent Hot Update on launch when lightweight Web OTA zip is available!
            if (info.webOtaZipUrl != null && !info.webOtaZipUrl.isEmpty()
                    && GitHubUpdater.downloadAndApplyWebOta(activity, info.webOtaZipUrl, info.latestTag)) {
                activity.runOnUiThread(() -> {
                    hideBanner();
                    Toast.makeText(activity, "🚀 تم تطبيق التحديث الفوري تلقائياً (" + info.latestTag + ") ✓",
                            Toast.LENGTH_LONG).show();
                    reloadFreshBundle("?hot=");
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
        boolean zip = url != null && url.toLowerCase().endsWith(".zip");
        showUpdateBanner(tag, zip ? "" : url, zip ? url : "");
    }

    private void showUpdateBanner(String tag, String apkUrl, String otaZipUrl) {
        pendingUpdateTag = tag;
        pendingUpdateUrl = apkUrl != null ? apkUrl : "";
        pendingOtaZipUrl = otaZipUrl != null ? otaZipUrl : "";
        if (updateBarText != null) {
            boolean isInstantOta = !pendingOtaZipUrl.isEmpty();
            updateBarText.setText(ApkSelfUpdater.isAwaitingPermission()
                    ? "التحديث جاهز — اضغط «تثبيت» واسمح بتثبيت التطبيقات"
                    : isInstantOta
                    ? "🚀 تحديث فوري جاهز (" + tag + ") — بدون APK"
                    : "🚀 يتوفر إصدار جديد لإيقاع اليوم (" + tag + ")");
        }
        if (updateBar != null) {
            updateBar.setVisibility(View.VISIBLE);
        }
    }

    private void startPendingUpdateDownload() {
        // Fast Path: Instant 2-second Web OTA update inside filesDir/ota_www (NO APK download or reinstall!)
        if (pendingOtaZipUrl != null && !pendingOtaZipUrl.isEmpty()) {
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
        pendingUpdateTag = tag;
        pendingUpdateUrl = apkUrl;
        pendingOtaZipUrl = "";
        startApkFallbackDownload();
    }

    private void startApkFallbackDownload() {
        if (ApkSelfUpdater.isAwaitingPermission()) {
            if (!ApkSelfUpdater.installPending(activity)) ApkSelfUpdater.openPermissionSettings(activity);
            return;
        }
        if (pendingUpdateUrl == null || pendingUpdateUrl.isEmpty()) return;
        ApkSelfUpdater.start(activity, pendingUpdateUrl);
        showApkProgress(0);
    }
}
