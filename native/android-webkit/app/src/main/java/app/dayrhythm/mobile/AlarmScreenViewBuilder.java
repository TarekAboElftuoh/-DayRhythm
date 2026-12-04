package app.dayrhythm.mobile;

import android.animation.ObjectAnimator;
import android.animation.ValueAnimator;
import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** Builds and styles the lock screen alert card shown by AlarmActivity, and owns its animations. */
final class AlarmScreenViewBuilder {
    interface Actions {
        void onDone();
        void onSnooze(int minutes);
        void onDismiss();
    }

    private final Activity activity;
    private final Actions actions;
    private ObjectAnimator pulseAnim = null;
    private ObjectAnimator cardAlphaAnim = null;
    private ObjectAnimator cardScaleXAnim = null;
    private ObjectAnimator cardScaleYAnim = null;
    TextView elapsedView = null;

    AlarmScreenViewBuilder(Activity activity, Actions actions) {
        this.activity = activity;
        this.actions = actions;
    }

    View build() {
        Intent src = activity.getIntent();
        String title = src != null ? src.getStringExtra(ReminderAlarmReceiver.EXTRA_TITLE) : "";
        String body = src != null ? src.getStringExtra(ReminderAlarmReceiver.EXTRA_BODY) : "";
        String kind = src != null ? src.getStringExtra(ReminderAlarmReceiver.EXTRA_KIND) : "general";
        if (kind == null) kind = "general";

        boolean isMed = "medication".equals(kind);
        boolean isWater = "water".equals(kind);
        boolean isCharge = "charge".equals(kind);
        int accentColor = isMed ? 0xFFFB7185 : isCharge ? 0xFF4ADE80 : 0xFF7FFFD4; // Rose for meds, Emerald for battery, Aqua for others

        String fusionRaw = src != null ? src.getStringExtra(ReminderAlarmReceiver.EXTRA_FUSION) : null;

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

        String sourceLabel = AlarmCardStyle.categoryLabel(kind, src != null ? src.getStringExtra(ReminderAlarmReceiver.EXTRA_ALARM_ID) : "", fusionRaw);

        String timeNow12h = new SimpleDateFormat("hh:mm a", new Locale("ar")).format(new Date());

        // Root container: Full screen pure AMOLED black
        FrameLayout root = new FrameLayout(activity);
        root.setBackgroundColor(Color.BLACK);
        root.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);

        // Center card container
        LinearLayout card = new LinearLayout(activity);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setGravity(Gravity.CENTER_HORIZONTAL);
        card.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        card.setPadding(dp(22), dp(26), dp(22), dp(24));

        GradientDrawable cardBg = new GradientDrawable();
        cardBg.setColor(Color.BLACK); // true AMOLED
        cardBg.setCornerRadius(dp(30));
        cardBg.setStroke(dp(2), accentColor);
        card.setBackground(cardBg);

        FrameLayout.LayoutParams cardLp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.CENTER
        );
        cardLp.leftMargin = dp(18);
        cardLp.rightMargin = dp(18);
        card.setLayoutParams(cardLp);

        // Eye-catching breathing & pulsing animation for OnePlus 12R lock screen ("تبداء تظهر وتطفي")
        cardAlphaAnim = breathe(card, "alpha", 0.72f, 1.0f, 750);
        cardScaleXAnim = breathe(card, "scaleX", 0.985f, 1.015f, 750);
        cardScaleYAnim = breathe(card, "scaleY", 0.985f, 1.015f, 750);

        // 1. Emoji Breathing Glow Ring
        FrameLayout ringContainer = new FrameLayout(activity);
        LinearLayout.LayoutParams ringContainerLp = new LinearLayout.LayoutParams(dp(108), dp(108));
        ringContainerLp.bottomMargin = dp(16);
        ringContainer.setLayoutParams(ringContainerLp);

        // Outer pulsing glow
        View outerGlow = new View(activity);
        GradientDrawable glowBg = new GradientDrawable();
        glowBg.setShape(GradientDrawable.OVAL);
        glowBg.setColor(accentColor & 0x28FFFFFF);
        outerGlow.setBackground(glowBg);
        FrameLayout.LayoutParams glowLp = new FrameLayout.LayoutParams(dp(108), dp(108), Gravity.CENTER);
        ringContainer.addView(outerGlow, glowLp);

        pulseAnim = breathe(outerGlow, "alpha", 0.35f, 0.95f, 1200);

        // Inner solid circle
        TextView emojiView = new TextView(activity);
        emojiView.setText(emoji);
        emojiView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 44);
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
        TextView sourceView = new TextView(activity);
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
        TextView titleView = new TextView(activity);
        titleView.setText(cleanTitle);
        titleView.setTextColor(Color.WHITE);
        titleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 24);
        titleView.setTypeface(Typeface.DEFAULT_BOLD);
        titleView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        titleLp.topMargin = dp(12);
        card.addView(titleView, titleLp);

        // 4. Structured Description Box (body)
        if (body != null && !body.trim().isEmpty()) {
            TextView bodyView = new TextView(activity);
            bodyView.setText(body.trim());
            bodyView.setTextColor(0xFFE4E4E7);
            bodyView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
            bodyView.setGravity(Gravity.CENTER);
            bodyView.setLineSpacing(dp(4), 1.05f);
            bodyView.setPadding(dp(14), dp(10), dp(14), dp(10));
            GradientDrawable bodyBg = new GradientDrawable();
            bodyBg.setColor(Color.BLACK);
            bodyBg.setCornerRadius(dp(16));
            bodyBg.setStroke(dp(1), 0x1FFFFFFF);
            bodyView.setBackground(bodyBg);
            LinearLayout.LayoutParams bodyLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            bodyLp.topMargin = dp(10);
            card.addView(bodyView, bodyLp);
        }

        // Next upcoming preview inside lockscreen card
        String nextUp = ReminderAlarmReceiver.findNextScheduledSummary(activity, src != null ? src.getStringExtra(ReminderAlarmReceiver.EXTRA_ALARM_ID) : "");
        if (!nextUp.isEmpty()) {
            TextView nextView = new TextView(activity);
            nextView.setText("⏭ التالي بعدها: " + nextUp);
            nextView.setTextColor(0xFFA1A1AA);
            nextView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
            nextView.setGravity(Gravity.CENTER);
            LinearLayout.LayoutParams nextLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            nextLp.topMargin = dp(8);
            card.addView(nextView, nextLp);
        }

        // 5. Elapsed Counter ("بدأ من 00:00")
        elapsedView = new TextView(activity);
        elapsedView.setText("بدأ من 00:00");
        elapsedView.setTextColor(0xFF9CA3AF);
        elapsedView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        elapsedView.setTypeface(Typeface.MONOSPACE);
        elapsedView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams elapsedLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        elapsedLp.topMargin = dp(10);
        card.addView(elapsedView, elapsedLp);

        // 6. Big Primary Action Button
        String primaryLabel = isWater ? "شربت كوب ماء" : isMed ? "أخذت الجرعة" : isCharge ? "فصلت الشاحن" : "تم";
        TextView primaryBtn = new TextView(activity);
        primaryBtn.setText(primaryLabel);
        primaryBtn.setGravity(Gravity.CENTER);
        primaryBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
        primaryBtn.setTypeface(Typeface.DEFAULT_BOLD);
        primaryBtn.setTextColor(Color.BLACK);
        GradientDrawable pBg = new GradientDrawable();
        pBg.setCornerRadius(dp(18));
        pBg.setColor(accentColor);
        primaryBtn.setBackground(pBg);
        primaryBtn.setOnClickListener(v -> actions.onDone());

        LinearLayout.LayoutParams pLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(54));
        pLp.topMargin = dp(24);
        card.addView(primaryBtn, pLp);

        // 7. Snooze Row (5m, 10m, 15m)
        LinearLayout snoozeRow = new LinearLayout(activity);
        snoozeRow.setOrientation(LinearLayout.HORIZONTAL);
        snoozeRow.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        LinearLayout.LayoutParams sRowLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        sRowLp.topMargin = dp(10);
        snoozeRow.setLayoutParams(sRowLp);

        int[] snoozeOptions = new int[]{5, 10, 15};
        for (int i = 0; i < snoozeOptions.length; i++) {
            final int sMin = snoozeOptions[i];
            TextView sBtn = new TextView(activity);
            sBtn.setText("تأجيل " + sMin + " د");
            sBtn.setGravity(Gravity.CENTER);
            sBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
            sBtn.setTypeface(Typeface.DEFAULT_BOLD);
            sBtn.setTextColor(0xFFE4E4E7);

            GradientDrawable sBg = new GradientDrawable();
            sBg.setCornerRadius(dp(14));
            sBg.setColor(Color.BLACK);
            sBg.setStroke(dp(1), 0x33FFFFFF);
            sBtn.setBackground(sBg);
            sBtn.setOnClickListener(v -> actions.onSnooze(sMin));

            LinearLayout.LayoutParams btnLp = new LinearLayout.LayoutParams(0, dp(44), 1.0f);
            if (i > 0) {
                btnLp.rightMargin = dp(6);
            }
            snoozeRow.addView(sBtn, btnLp);
        }
        card.addView(snoozeRow);

        // 8. Dismiss Only Link
        TextView dismissBtn = new TextView(activity);
        dismissBtn.setText("إيقاف التنبيه فقط");
        dismissBtn.setGravity(Gravity.CENTER);
        dismissBtn.setTextColor(0xFF71717A);
        dismissBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        dismissBtn.setPadding(dp(12), dp(10), dp(12), dp(6));
        dismissBtn.setOnClickListener(v -> actions.onDismiss());

        LinearLayout.LayoutParams disLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        disLp.topMargin = dp(6);
        card.addView(dismissBtn, disLp);

        root.addView(AlarmCardStyle.scrollable(activity, card));
        return root;
    }

    private static ObjectAnimator breathe(View target, String property, float from, float to, long durationMs) {
        ObjectAnimator anim = ObjectAnimator.ofFloat(target, property, from, to);
        anim.setDuration(durationMs);
        anim.setRepeatMode(ValueAnimator.REVERSE);
        anim.setRepeatCount(ValueAnimator.INFINITE);
        anim.start();
        return anim;
    }

    void cancelAnimations() {
        if (pulseAnim != null && pulseAnim.isRunning()) pulseAnim.cancel();
        if (cardAlphaAnim != null && cardAlphaAnim.isRunning()) cardAlphaAnim.cancel();
        if (cardScaleXAnim != null && cardScaleXAnim.isRunning()) cardScaleXAnim.cancel();
        if (cardScaleYAnim != null && cardScaleYAnim.isRunning()) cardScaleYAnim.cancel();
    }

    private int dp(int v) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, activity.getResources().getDisplayMetrics()));
    }
}
