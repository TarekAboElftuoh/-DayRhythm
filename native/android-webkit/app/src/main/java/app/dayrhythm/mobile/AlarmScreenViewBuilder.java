package app.dayrhythm.mobile;

import android.animation.ObjectAnimator;
import android.animation.ValueAnimator;
import android.app.Activity;
import android.content.Intent;
import android.graphics.Typeface;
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
    private final AlarmGlassTheme theme;
    private ObjectAnimator pulseAnim = null;
    private ObjectAnimator cardAlphaAnim = null;
    private ObjectAnimator cardScaleXAnim = null;
    private ObjectAnimator cardScaleYAnim = null;
    TextView elapsedView = null;

    AlarmScreenViewBuilder(Activity activity, Actions actions) {
        this.activity = activity;
        this.actions = actions;
        this.theme = AlarmGlassTheme.load(activity);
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
        int accentColor = theme.accent(kind);
        String alarmId = src != null ? src.getStringExtra(ReminderAlarmReceiver.EXTRA_ALARM_ID) : "";
        String fusionRaw = src != null ? src.getStringExtra(ReminderAlarmReceiver.EXTRA_FUSION) : null;

        String defEmoji = isWater ? "💧" : isMed ? "💊" : isCharge ? "🔋" : "prayer".equals(kind) ? "🕌" : "general".equals(kind) ? "🔔" : "📅";
        String[] parts = AlarmCardParts.splitEmoji(defEmoji, title);
        String emoji = parts[0];
        String cleanTitle = parts[1];
        if (cleanTitle.isEmpty()) {
            cleanTitle = isWater ? "موعد شرب كوب ماء" : isMed ? "موعد تناول العلاج" : isCharge ? "وصل شحن البطارية للحد المحدد" : "تنبيه إيقاع اليوم";
        }
        String sourceLabel = AlarmCardStyle.categoryLabel(kind, alarmId, fusionRaw);
        String timeNow12h = new SimpleDateFormat("hh:mm a", new Locale("ar")).format(new Date());

        FrameLayout root = new FrameLayout(activity);
        root.setBackgroundColor(theme.root);
        root.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);

        LinearLayout card = new LinearLayout(activity);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setGravity(Gravity.CENTER_HORIZONTAL);
        card.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        card.setPadding(dp(22), dp(26), dp(22), dp(24));
        card.setBackground(theme.cardBackground(dp(28), dp(1)));
        FrameLayout.LayoutParams cardLp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER);
        cardLp.setMarginStart(dp(18));
        cardLp.setMarginEnd(dp(18));
        card.setLayoutParams(cardLp);

        // Breathing card + pulsing halo (lock-screen attention on OnePlus 12R)
        cardAlphaAnim = breathe(card, "alpha", 0.72f, 1.0f, 750);
        cardScaleXAnim = breathe(card, "scaleX", 0.985f, 1.015f, 750);
        cardScaleYAnim = breathe(card, "scaleY", 0.985f, 1.015f, 750);
        View[] glow = new View[1];
        card.addView(AlarmCardParts.emojiRing(activity, theme, emoji, accentColor, glow));
        pulseAnim = breathe(glow[0], "alpha", 0.35f, 0.95f, 1200);

        TextView sourceView = AlarmCardParts.text(activity,
                sourceLabel == null || sourceLabel.isEmpty() || cleanTitle.contains(sourceLabel) ? timeNow12h : sourceLabel + " · " + timeNow12h, accentColor, 13, true);
        sourceView.setMinHeight(dp(32));
        sourceView.setPadding(dp(14), dp(6), dp(14), dp(6));
        sourceView.setBackground(AlarmCardParts.shape(accentColor & 0x18FFFFFF, dp(99), dp(1), accentColor & 0x44FFFFFF));
        card.addView(sourceView);

        card.addView(AlarmCardParts.text(activity, cleanTitle, theme.ink, 24, true), AlarmCardParts.wrap(dp(12)));

        if (body != null && !body.trim().isEmpty()
                && !LiveStatusText.itemName(body).equalsIgnoreCase(LiveStatusText.itemName(cleanTitle))) {
            TextView bodyView = AlarmCardParts.text(activity, body.trim(), theme.ink, 14, false);
            bodyView.setLineSpacing(dp(4), 1.05f);
            bodyView.setPadding(dp(14), dp(10), dp(14), dp(10));
            bodyView.setBackground(AlarmCardParts.shape(theme.fieldFill, dp(16), dp(1), theme.fieldStroke));
            LinearLayout.LayoutParams bodyLp = AlarmCardParts.wrap(dp(10));
            bodyLp.width = ViewGroup.LayoutParams.MATCH_PARENT;
            card.addView(bodyView, bodyLp);
        }

        String nextUp = AlarmNotifier.findNextScheduledSummary(activity, alarmId, title);
        if (!nextUp.isEmpty()) {
            card.addView(AlarmCardParts.text(activity, "⏭ التالي بعدها: " + nextUp, theme.muted, 12, false), AlarmCardParts.wrap(dp(8)));
        }

        elapsedView = AlarmCardParts.text(activity, "بدأ من 00:00", theme.muted, 12, false);
        elapsedView.setTypeface(Typeface.MONOSPACE);
        card.addView(elapsedView, AlarmCardParts.wrap(dp(10)));

        // Primary action: solid semantic accent, 56dp tall
        String primaryLabel = isWater ? "شربت كوب ماء" : isMed ? "أخذت الجرعة" : isCharge ? "فصلت الشاحن" : "تم";
        TextView primaryBtn = AlarmCardParts.text(activity, primaryLabel, theme.accentInk, 17, true);
        primaryBtn.setBackground(AlarmCardParts.shape(accentColor, dp(18), 0, 0));
        primaryBtn.setOnClickListener(v -> actions.onDone());
        card.addView(primaryBtn, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(56)));
        ((LinearLayout.LayoutParams) primaryBtn.getLayoutParams()).topMargin = dp(24);

        card.addView(AlarmCardParts.snoozeRow(activity, theme, new int[]{5, 10, 15}, actions::onSnooze));

        TextView dismissBtn = AlarmCardParts.text(activity, "إيقاف التنبيه فقط", theme.muted, 12, false);
        dismissBtn.setMinHeight(dp(48));
        dismissBtn.setPadding(dp(16), dp(8), dp(16), dp(8));
        dismissBtn.setOnClickListener(v -> actions.onDismiss());
        card.addView(dismissBtn, AlarmCardParts.wrap(dp(6)));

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
        return AlarmCardParts.dp(activity, v);
    }
}
