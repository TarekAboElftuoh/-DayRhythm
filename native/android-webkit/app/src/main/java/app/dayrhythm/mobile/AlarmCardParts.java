package app.dayrhythm.mobile;

import android.app.Activity;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

/** Small view factories for the lock-screen alert card (glass-themed). */
final class AlarmCardParts {
    private AlarmCardParts() {
    }

    static int dp(Activity a, int v) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, a.getResources().getDisplayMetrics()));
    }

    /** Returns {emoji, title}: a leading emoji token is split off the title. */
    static String[] splitEmoji(String emoji, String title) {
        String clean = title == null ? "" : title.trim();
        if (!clean.isEmpty()) {
            int cp = clean.codePointAt(0);
            if (Character.getType(cp) == Character.OTHER_SYMBOL || Character.isSurrogate(clean.charAt(0))) {
                int end = clean.indexOf(' ');
                if (end > 0) return new String[]{clean.substring(0, end), clean.substring(end + 1).trim()};
            }
        }
        return new String[]{emoji, clean};
    }

    static TextView text(Activity a, String s, int color, int sp, boolean bold) {
        TextView v = new TextView(a);
        v.setText(s);
        v.setTextColor(color);
        v.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        v.setGravity(Gravity.CENTER);
        if (bold) v.setTypeface(Typeface.DEFAULT_BOLD);
        return v;
    }

    static LinearLayout.LayoutParams wrap(int topMarginPx) {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.topMargin = topMarginPx;
        return lp;
    }

    static GradientDrawable shape(int fill, int radiusPx, int strokePx, int stroke) {
        GradientDrawable d = new GradientDrawable();
        d.setColor(fill);
        d.setCornerRadius(radiusPx);
        if (strokePx > 0) d.setStroke(strokePx, stroke);
        return d;
    }

    /** Pulsing accent halo + emoji disc. Returns the glow view through glowOut[0] for animation. */
    static FrameLayout emojiRing(Activity a, AlarmGlassTheme t, String emoji, int accent, View[] glowOut) {
        FrameLayout box = new FrameLayout(a);
        LinearLayout.LayoutParams boxLp = new LinearLayout.LayoutParams(dp(a, 108), dp(a, 108));
        boxLp.bottomMargin = dp(a, 16);
        box.setLayoutParams(boxLp);
        View glow = new View(a);
        GradientDrawable g = new GradientDrawable();
        g.setShape(GradientDrawable.OVAL);
        g.setColor(accent & 0x24FFFFFF);
        glow.setBackground(g);
        box.addView(glow, new FrameLayout.LayoutParams(dp(a, 108), dp(a, 108), Gravity.CENTER));
        glowOut[0] = glow;
        TextView disc = text(a, emoji, t.ink, 44, false);
        GradientDrawable ring = new GradientDrawable();
        ring.setShape(GradientDrawable.OVAL);
        ring.setColor(t.fieldFill);
        ring.setStroke(dp(a, 1), accent & 0xAAFFFFFF);
        disc.setBackground(ring);
        box.addView(disc, new FrameLayout.LayoutParams(dp(a, 86), dp(a, 86), Gravity.CENTER));
        return box;
    }

    /** Snooze buttons (>=48dp) in an RTL row; each calls onPick with its minutes. */
    static LinearLayout snoozeRow(Activity a, AlarmGlassTheme t, int[] minutes, java.util.function.IntConsumer onPick) {
        LinearLayout row = new LinearLayout(a);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        row.setLayoutParams(wrap(dp(a, 10)));
        row.getLayoutParams().width = ViewGroup.LayoutParams.MATCH_PARENT;
        for (int i = 0; i < minutes.length; i++) {
            final int m = minutes[i];
            TextView b = text(a, "تأجيل " + m + " د", t.ink, 13, true);
            b.setBackground(shape(t.fieldFill, dp(a, 14), dp(a, 1), t.fieldStroke));
            b.setOnClickListener(v -> onPick.accept(m));
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, dp(a, 48), 1.0f);
            if (i > 0) lp.setMarginStart(dp(a, 6));
            row.addView(b, lp);
        }
        return row;
    }
}
