package app.dayrhythm.mobile;

import android.animation.ObjectAnimator;
import android.animation.ValueAnimator;
import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.ColorFilter;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PixelFormat;
import android.graphics.RectF;
import android.graphics.drawable.Drawable;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * High-visibility Lock Screen Alert Card tailored for OnePlus 12R (1.5K 19.8:9 ProXDR AMOLED).
 * Replicates the exact visual design of the PC desktop alert card (SecondaryScreenAlert):
 * - AMOLED Pure Black canvas
 * - Breathing aqua / coral pulsing ring around the category emoji
 * - Category badge with live 12h time
 * - Clean bold title and description
 * - Live elapsed stopwatch ("بدأ من 00:15")
 * - Big primary action button ("شربت كوب ماء" / "أخذت الجرعة" / "تم")
 * - 3-tier Snooze row (5m, 10m, 15m)
 * - Dismiss-only action
 */
public class AlarmActivity extends Activity {
    public static final String ACTION_CLOSE_ALARM_UI = "app.dayrhythm.mobile.ACTION_CLOSE_ALARM_UI";
    public static volatile AlarmActivity activeInstance = null;

    /**
     * Fused sun-habit card background: two right triangles split along the 135° diagonal
     * (habit colour top-start, sun-session colour bottom-end) under a dark AMOLED scrim so Arabic RTL text stays crisp.
     */
    private static final class FusionTrianglesDrawable extends Drawable {
        private final int primary;
        private final int secondary;
        private final int stroke;
        private final float radius;
        private final float strokeWidth;
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Path clip = new Path();
        private final Path tri = new Path();

        FusionTrianglesDrawable(int primary, int secondary, int stroke, float radius, float strokeWidth) {
            this.primary = primary;
            this.secondary = secondary;
            this.stroke = stroke;
            this.radius = radius;
            this.strokeWidth = strokeWidth;
        }

        @Override
        public void draw(Canvas c) {
            RectF b = new RectF(getBounds());
            if (b.isEmpty()) return;
            clip.reset();
            clip.addRoundRect(b, radius, radius, Path.Direction.CW);
            int save = c.save();
            c.clipPath(clip);
            paint.setStyle(Paint.Style.FILL);
            paint.setColor(primary);
            tri.reset();
            tri.moveTo(b.left, b.top);
            tri.lineTo(b.right, b.top);
            tri.lineTo(b.left, b.bottom);
            tri.close();
            c.drawPath(tri, paint);
            paint.setColor(secondary);
            tri.reset();
            tri.moveTo(b.right, b.top);
            tri.lineTo(b.right, b.bottom);
            tri.lineTo(b.left, b.bottom);
            tri.close();
            c.drawPath(tri, paint);
            paint.setColor(0xB8000000); // AMOLED scrim
            c.drawRect(b, paint);
            c.restoreToCount(save);
            paint.setStyle(Paint.Style.STROKE);
            paint.setStrokeWidth(strokeWidth);
            paint.setColor(stroke);
            float half = strokeWidth / 2f;
            c.drawRoundRect(new RectF(b.left + half, b.top + half, b.right - half, b.bottom - half), radius, radius, paint);
        }

        @Override public void setAlpha(int alpha) { paint.setAlpha(alpha); }
        @Override public void setColorFilter(ColorFilter cf) { paint.setColorFilter(cf); }
        @Override public int getOpacity() { return PixelFormat.TRANSLUCENT; }
    }

    private static int parseHex(String hex, int fallback) {
        try {
            return hex == null || hex.isEmpty() ? fallback : (0xFF000000 | Color.parseColor(hex));
        } catch (Exception e) {
            return fallback;
        }
    }

    private final Handler handler = new Handler(Looper.getMainLooper());
    private long startedAtMs = 0L;
    private TextView elapsedView = null;
    private final Runnable autoTimeoutRunnable = () -> {
        if (!isFinishing()) {
            ReminderAlarmReceiver.stopRinging();
            finish();
        }
    };
    private ObjectAnimator pulseAnim = null;
    private ObjectAnimator cardAlphaAnim = null;
    private ObjectAnimator cardScaleXAnim = null;
    private ObjectAnimator cardScaleYAnim = null;
    private PowerManager.WakeLock activityWakeLock = null;

    private final Runnable elapsedRunnable = new Runnable() {
        @Override
        public void run() {
            if (isFinishing() || isDestroyed()) return;
            if (elapsedView != null && startedAtMs > 0L) {
                long sec = Math.max(0L, (System.currentTimeMillis() - startedAtMs) / 1000L);
                long m = sec / 60L;
                long s = sec % 60L;
                String timeStr = String.format(Locale.US, "%02d:%02d", m, s);
                elapsedView.setText("بدأ من " + timeStr);
            }
            handler.postDelayed(this, 1000L);
        }
    };

    private final BroadcastReceiver closeReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            finish();
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        activeInstance = this;
        setVolumeControlStream(android.media.AudioManager.STREAM_ALARM);

        // Turn on screen and show directly over lock screen without requesting keyguard dismissal or unlocking
        getWindow().addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                        | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
                        | WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
        );
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        }

        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                activityWakeLock = pm.newWakeLock(
                        PowerManager.SCREEN_BRIGHT_WAKE_LOCK
                                | PowerManager.ACQUIRE_CAUSES_WAKEUP
                                | PowerManager.ON_AFTER_RELEASE,
                        "DayRhythm:AlarmActivityWakeLock"
                );
                activityWakeLock.acquire(60_000L);
            }
        } catch (Exception ignored) {
        }

        // Auto-close card after 1 minute so ReminderAlarmReceiver can auto-snooze 5 minutes if unacknowledged
        handler.postDelayed(autoTimeoutRunnable, 60_000L);

        getWindow().setStatusBarColor(Color.BLACK);
        getWindow().setNavigationBarColor(Color.BLACK);

        startedAtMs = System.currentTimeMillis();

        Intent src = getIntent();
        String title = src != null ? src.getStringExtra(ReminderAlarmReceiver.EXTRA_TITLE) : "";
        String body = src != null ? src.getStringExtra(ReminderAlarmReceiver.EXTRA_BODY) : "";
        String kind = src != null ? src.getStringExtra(ReminderAlarmReceiver.EXTRA_KIND) : "general";
        if (kind == null) kind = "general";

        boolean isMed = "medication".equals(kind);
        boolean isWater = "water".equals(kind);
        boolean isCharge = "charge".equals(kind);
        int accentColor = isMed ? 0xFFFB7185 : isCharge ? 0xFF4ADE80 : 0xFF7FFFD4; // Rose for meds, Emerald for battery, Aqua for others

        // Fused sun-habit alarm (optional): diagonal two-triangle card, both emojis, fused description.
        String fusionRaw = src != null ? src.getStringExtra(ReminderAlarmReceiver.EXTRA_FUSION) : null;
        String fusedSecondaryEmoji = "";
        String fusedDescription = "";
        int fusedPrimary = accentColor;
        int fusedSecondary = 0xFFF59E0B;
        boolean isFused = false;
        if (fusionRaw != null && !fusionRaw.isEmpty()) {
            try {
                JSONObject fj = new JSONObject(fusionRaw);
                fusedSecondaryEmoji = fj.optString("secondaryEmoji", "");
                isFused = !fj.optString("habitId", "").isEmpty() && !fusedSecondaryEmoji.isEmpty();
                fusedPrimary = parseHex(fj.optString("primaryColorHex", ""), 0xFF38BDF8);
                fusedSecondary = parseHex(fj.optString("secondaryColorHex", ""), 0xFFF59E0B);
                fusedDescription = fj.optString("fusedDescriptionAr", "").trim();
            } catch (Exception ignored) {
                isFused = false;
            }
        }
        if (isFused) accentColor = fusedPrimary;

        // Extract emoji and clean title
        String emoji = isWater ? "💧" : isMed ? "💊" : isCharge ? "🔋" : "prayer".equals(kind) ? "🕌" : "general".equals(kind) ? "🔔" : "📅";
        String cleanTitle = title == null ? "" : title.trim();
        if (!cleanTitle.isEmpty()) {
            int cp = cleanTitle.codePointAt(0);
            if (Character.getType(cp) == Character.OTHER_SYMBOL || Character.isSurrogate(cleanTitle.charAt(0))) {
                int end = cleanTitle.indexOf(' ');
                if (end > 0) {
                    emoji = cleanTitle.substring(0, end);
                    cleanTitle = cleanTitle.substring(end + 1).trim();
                }
            }
        }
        if (cleanTitle.isEmpty()) {
            cleanTitle = isWater ? "موعد شرب كوب ماء" : isMed ? "موعد تناول العلاج" : isCharge ? "وصل شحن البطارية للحد المحدد" : "تنبيه إيقاع اليوم";
        }

        String sourceLabel = isFused
                ? "عادات اليوم · الأشعة المفيدة"
                : isWater
                ? "ترطيب يومي"
                : isMed
                    ? "العلاجات والأدوية"
                    : isCharge
                        ? "حماية البطارية الذكية"
                        : "prayer".equals(kind)
                            ? "مواقيت الصلاة"
                            : "calendar".equals(kind) || "event".equals(kind)
                                ? "تقويم Google"
                                : "task".equals(kind)
                                    ? "مهام اليوم"
                                    : "إيقاع اليوم";

        String timeNow12h = new SimpleDateFormat("hh:mm a", new Locale("ar")).format(new Date());

        // Root container: Full screen pure AMOLED black
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        root.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);

        // Center card container
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setGravity(Gravity.CENTER_HORIZONTAL);
        card.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        card.setPadding(dp(22), dp(26), dp(22), dp(24));

        GradientDrawable cardBg = new GradientDrawable();
        cardBg.setColor(0xFF0B0E14); // Dark obsidian glass
        cardBg.setCornerRadius(dp(30));
        cardBg.setStroke(dp(2), accentColor);
        if (isFused) {
            card.setBackground(new FusionTrianglesDrawable(fusedPrimary, fusedSecondary, accentColor, dp(30), dp(2)));
        } else {
            card.setBackground(cardBg);
        }

        FrameLayout.LayoutParams cardLp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.CENTER
        );
        cardLp.leftMargin = dp(18);
        cardLp.rightMargin = dp(18);
        card.setLayoutParams(cardLp);

        // Eye-catching breathing & pulsing animation for OnePlus 12R lock screen ("تبداء تظهر وتطفي")
        cardAlphaAnim = ObjectAnimator.ofFloat(card, "alpha", 0.72f, 1.0f);
        cardAlphaAnim.setDuration(750);
        cardAlphaAnim.setRepeatMode(ValueAnimator.REVERSE);
        cardAlphaAnim.setRepeatCount(ValueAnimator.INFINITE);
        cardAlphaAnim.start();

        cardScaleXAnim = ObjectAnimator.ofFloat(card, "scaleX", 0.985f, 1.015f);
        cardScaleXAnim.setDuration(750);
        cardScaleXAnim.setRepeatMode(ValueAnimator.REVERSE);
        cardScaleXAnim.setRepeatCount(ValueAnimator.INFINITE);
        cardScaleXAnim.start();

        cardScaleYAnim = ObjectAnimator.ofFloat(card, "scaleY", 0.985f, 1.015f);
        cardScaleYAnim.setDuration(750);
        cardScaleYAnim.setRepeatMode(ValueAnimator.REVERSE);
        cardScaleYAnim.setRepeatCount(ValueAnimator.INFINITE);
        cardScaleYAnim.start();

        // 1. Emoji Breathing Glow Ring
        FrameLayout ringContainer = new FrameLayout(this);
        LinearLayout.LayoutParams ringContainerLp = new LinearLayout.LayoutParams(dp(108), dp(108));
        ringContainerLp.bottomMargin = dp(16);
        ringContainer.setLayoutParams(ringContainerLp);

        // Outer pulsing glow
        View outerGlow = new View(this);
        GradientDrawable glowBg = new GradientDrawable();
        glowBg.setShape(GradientDrawable.OVAL);
        glowBg.setColor(accentColor & 0x28FFFFFF);
        outerGlow.setBackground(glowBg);
        FrameLayout.LayoutParams glowLp = new FrameLayout.LayoutParams(dp(108), dp(108), Gravity.CENTER);
        ringContainer.addView(outerGlow, glowLp);

        pulseAnim = ObjectAnimator.ofFloat(outerGlow, "alpha", 0.35f, 0.95f);
        pulseAnim.setDuration(1200);
        pulseAnim.setRepeatMode(ValueAnimator.REVERSE);
        pulseAnim.setRepeatCount(ValueAnimator.INFINITE);
        pulseAnim.start();

        // Inner solid circle
        TextView emojiView = new TextView(this);
        emojiView.setText(isFused ? emoji + fusedSecondaryEmoji : emoji);
        emojiView.setTextSize(TypedValue.COMPLEX_UNIT_SP, isFused ? 30 : 44);
        emojiView.setGravity(Gravity.CENTER);
        GradientDrawable innerRing = new GradientDrawable();
        innerRing.setShape(GradientDrawable.OVAL);
        innerRing.setColor(Color.BLACK);
        innerRing.setStroke(dp(2), accentColor & 0xAAFFFFFF);
        emojiView.setBackground(innerRing);
        FrameLayout.LayoutParams innerRingLp = new FrameLayout.LayoutParams(dp(86), dp(86), Gravity.CENTER);
        ringContainer.addView(emojiView, innerRingLp);

        card.addView(ringContainer);

        // 2. Source Badge Pill (e.g., ترطيب يومي · 06:30 م)
        TextView sourceView = new TextView(this);
        sourceView.setText(sourceLabel + " · " + timeNow12h);
        sourceView.setTextColor(accentColor);
        sourceView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        sourceView.setTypeface(Typeface.DEFAULT_BOLD);
        sourceView.setGravity(Gravity.CENTER);
        sourceView.setPadding(dp(14), dp(6), dp(14), dp(6));
        GradientDrawable badgeBg = new GradientDrawable();
        badgeBg.setColor(accentColor & 0x18FFFFFF);
        badgeBg.setCornerRadius(dp(99));
        badgeBg.setStroke(dp(1), accentColor & 0x44FFFFFF);
        sourceView.setBackground(badgeBg);
        card.addView(sourceView);

        // 3. Title
        TextView titleView = new TextView(this);
        titleView.setText(cleanTitle);
        titleView.setTextColor(Color.WHITE);
        titleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 24);
        titleView.setTypeface(Typeface.DEFAULT_BOLD);
        titleView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        titleLp.topMargin = dp(12);
        card.addView(titleView, titleLp);

        // 4. Structured Description Box (body)
        String shownBody = isFused && !fusedDescription.isEmpty() ? fusedDescription : body;
        if (shownBody != null && !shownBody.trim().isEmpty()) {
            TextView bodyView = new TextView(this);
            bodyView.setText(shownBody.trim());
            bodyView.setTextColor(0xFFE4E4E7);
            bodyView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
            bodyView.setGravity(Gravity.CENTER);
            bodyView.setLineSpacing(dp(4), 1.05f);
            bodyView.setPadding(dp(14), dp(10), dp(14), dp(10));
            GradientDrawable bodyBg = new GradientDrawable();
            bodyBg.setColor(isFused ? 0x99000000 : 0xFF131823);
            bodyBg.setCornerRadius(dp(16));
            bodyBg.setStroke(dp(1), 0x1FFFFFFF);
            bodyView.setBackground(bodyBg);
            LinearLayout.LayoutParams bodyLp = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            bodyLp.topMargin = dp(10);
            card.addView(bodyView, bodyLp);
        }

        // Next upcoming preview inside lockscreen card
        String nextUp = ReminderAlarmReceiver.findNextScheduledSummary(this, src != null ? src.getStringExtra(ReminderAlarmReceiver.EXTRA_ALARM_ID) : "");
        if (!nextUp.isEmpty()) {
            TextView nextView = new TextView(this);
            nextView.setText("⏭ التالي بعدها: " + nextUp);
            nextView.setTextColor(0xFFA1A1AA);
            nextView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
            nextView.setGravity(Gravity.CENTER);
            LinearLayout.LayoutParams nextLp = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            nextLp.topMargin = dp(8);
            card.addView(nextView, nextLp);
        }

        // 5. Elapsed Counter ("بدأ من 00:00")
        elapsedView = new TextView(this);
        elapsedView.setText("بدأ من 00:00");
        elapsedView.setTextColor(0xFF9CA3AF);
        elapsedView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        elapsedView.setTypeface(Typeface.MONOSPACE);
        elapsedView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams elapsedLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        elapsedLp.topMargin = dp(10);
        card.addView(elapsedView, elapsedLp);

        // 6. Big Primary Action Button
        String primaryLabel = isWater ? "شربت كوب ماء" : isMed ? "أخذت الجرعة" : isCharge ? "فصلت الشاحن" : "تم";
        TextView primaryBtn = new TextView(this);
        primaryBtn.setText(primaryLabel);
        primaryBtn.setGravity(Gravity.CENTER);
        primaryBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
        primaryBtn.setTypeface(Typeface.DEFAULT_BOLD);
        primaryBtn.setTextColor(Color.BLACK);
        GradientDrawable pBg = new GradientDrawable();
        pBg.setCornerRadius(dp(18));
        pBg.setColor(accentColor);
        primaryBtn.setBackground(pBg);
        primaryBtn.setOnClickListener(v -> sendDoneAction());

        LinearLayout.LayoutParams pLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(54));
        pLp.topMargin = dp(24);
        card.addView(primaryBtn, pLp);

        // 7. Snooze Row (5m, 10m, 15m)
        LinearLayout snoozeRow = new LinearLayout(this);
        snoozeRow.setOrientation(LinearLayout.HORIZONTAL);
        snoozeRow.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        LinearLayout.LayoutParams sRowLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        sRowLp.topMargin = dp(10);
        snoozeRow.setLayoutParams(sRowLp);

        int[] snoozeOptions = new int[]{5, 10, 15};
        for (int i = 0; i < snoozeOptions.length; i++) {
            final int sMin = snoozeOptions[i];
            TextView sBtn = new TextView(this);
            sBtn.setText("تأجيل " + sMin + " د");
            sBtn.setGravity(Gravity.CENTER);
            sBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
            sBtn.setTypeface(Typeface.DEFAULT_BOLD);
            sBtn.setTextColor(0xFFE4E4E7);

            GradientDrawable sBg = new GradientDrawable();
            sBg.setCornerRadius(dp(14));
            sBg.setColor(0xFF181B22);
            sBg.setStroke(dp(1), 0x33FFFFFF);
            sBtn.setBackground(sBg);
            sBtn.setOnClickListener(v -> sendSnoozeAction(sMin));

            LinearLayout.LayoutParams btnLp = new LinearLayout.LayoutParams(
                    0, dp(44), 1.0f);
            if (i > 0) {
                btnLp.rightMargin = dp(6);
            }
            snoozeRow.addView(sBtn, btnLp);
        }
        card.addView(snoozeRow);

        // 8. Dismiss Only Link
        TextView dismissBtn = new TextView(this);
        dismissBtn.setText("إيقاف التنبيه فقط");
        dismissBtn.setGravity(Gravity.CENTER);
        dismissBtn.setTextColor(0xFF71717A);
        dismissBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        dismissBtn.setPadding(dp(12), dp(10), dp(12), dp(6));
        dismissBtn.setOnClickListener(v -> sendDismissAction());

        LinearLayout.LayoutParams disLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        disLp.topMargin = dp(6);
        card.addView(dismissBtn, disLp);

        root.addView(card);
        setContentView(root);

        // Start live elapsed timer
        handler.post(elapsedRunnable);

        // Register close broadcast listener
        IntentFilter f = new IntentFilter(ACTION_CLOSE_ALARM_UI);
        if (Build.VERSION.SDK_INT >= 33) {
            registerReceiver(closeReceiver, f, Context.RECEIVER_NOT_EXPORTED);
        } else {
            registerReceiver(closeReceiver, f);
        }

        // Actively watch for remote dismissals from PC (<600ms latency)
        CloudSignalClient.watchForRemoteDismiss(this, System.currentTimeMillis());
    }

    private void sendDoneAction() {
        Intent src = getIntent();
        boolean isWater = src != null && "water".equals(src.getStringExtra(ReminderAlarmReceiver.EXTRA_KIND));
        String waterOpId = "w_nat_" + Long.toString(System.currentTimeMillis(), 36);
        if (isWater) {
            // Full payload so the desktop logs the cup AND silences itself immediately.
            CloudSignalClient.sendAlarmDismiss(this, "water_confirmed", "water",
                    ReminderAlarmReceiver.localDateKey(), waterOpId);
        } else {
            CloudSignalClient.sendAlarmDismiss(this, "native_done");
        }
        if (MainActivity.activeInstance != null) {
            MainActivity.activeInstance.evaluateJavascriptInWebView(
                    "window.dispatchEvent(new CustomEvent('dayrhythm:alert-dismissed', { detail: { remote: true } }));"
            );
        }
        Intent i = new Intent(this, ReminderAlarmReceiver.class);
        i.setAction(ReminderAlarmReceiver.ACTION_MARK_DONE);
        if (src != null) i.putExtras(src);
        i.putExtra(ReminderAlarmReceiver.EXTRA_WATER_OP_ID, waterOpId);
        sendBroadcast(i);
        finish();
    }

    private void sendSnoozeAction(int minutes) {
        CloudSignalClient.sendAlarmDismiss(this, "native_snooze");
        if (MainActivity.activeInstance != null) {
            MainActivity.activeInstance.evaluateJavascriptInWebView(
                    "window.dispatchEvent(new CustomEvent('dayrhythm:alert-dismissed', { detail: { remote: true, snooze: true } }));"
            );
        }
        Intent src = getIntent();
        Intent i = new Intent(this, ReminderAlarmReceiver.class);
        i.setAction(ReminderAlarmReceiver.ACTION_SNOOZE);
        if (src != null) i.putExtras(src);
        i.putExtra(ReminderAlarmReceiver.EXTRA_SNOOZE_MIN, minutes);
        sendBroadcast(i);
        finish();
    }

    private void sendDismissAction() {
        CloudSignalClient.sendAlarmDismiss(this, "native_dismiss");
        if (MainActivity.activeInstance != null) {
            MainActivity.activeInstance.evaluateJavascriptInWebView(
                    "window.dispatchEvent(new CustomEvent('dayrhythm:alert-dismissed', { detail: { remote: true } }));"
            );
        }
        Intent src = getIntent();
        Intent i = new Intent(this, ReminderAlarmReceiver.class);
        i.setAction(ReminderAlarmReceiver.ACTION_DISMISS);
        if (src != null) i.putExtras(src);
        sendBroadcast(i);
        finish();
    }

    private int dp(int v) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics()));
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_VOLUME_DOWN
                || keyCode == KeyEvent.KEYCODE_VOLUME_UP
                || keyCode == KeyEvent.KEYCODE_POWER) {
            sendDismissAction();
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        recreate();
    }

    @Override
    protected void onDestroy() {
        if (activeInstance == this) {
            activeInstance = null;
        }
        handler.removeCallbacks(elapsedRunnable);
        handler.removeCallbacks(autoTimeoutRunnable);
        if (pulseAnim != null && pulseAnim.isRunning()) pulseAnim.cancel();
        if (cardAlphaAnim != null && cardAlphaAnim.isRunning()) cardAlphaAnim.cancel();
        if (cardScaleXAnim != null && cardScaleXAnim.isRunning()) cardScaleXAnim.cancel();
        if (cardScaleYAnim != null && cardScaleYAnim.isRunning()) cardScaleYAnim.cancel();
        if (activityWakeLock != null && activityWakeLock.isHeld()) {
            try {
                activityWakeLock.release();
            } catch (Exception ignored) {
            }
            activityWakeLock = null;
        }
        try {
            unregisterReceiver(closeReceiver);
        } catch (Exception ignored) {
        }
        // Keep CloudSignalClient remote dismiss watcher active until alarm is dismissed/silenced
        super.onDestroy();
    }
}
