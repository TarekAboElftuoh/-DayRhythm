package app.dayrhythm.mobile;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.ColorFilter;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PixelFormat;
import android.graphics.RectF;
import android.graphics.drawable.Drawable;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.ScrollView;

import org.json.JSONObject;

/** Look and labels shared by the lock-screen card and the alarm notification. */
final class AlarmCardStyle {
    private AlarmCardStyle() {
    }

    /** The alarm's real category. The web's sourceLabel wins; otherwise the id prefix, then the kind. */
    static String categoryLabel(String kind, String alarmId, String fusionJson) {
        if (fusionJson != null && !fusionJson.isEmpty()) {
            try {
                String label = new JSONObject(fusionJson).optString("sourceLabel", "");
                if (!label.isEmpty()) return label;
            } catch (Exception ignored) {
            }
        }
        String id = alarmId != null ? alarmId : "";
        if (id.startsWith("wake_")) return "منبه الاستيقاظ";
        if (id.startsWith("suhoor_")) return "منبه السحور";
        if (id.startsWith("sleep_nap_wake_")) return "منبه القيلولة";
        if (id.startsWith("sleep_")) return "منبه النوم";
        if (id.startsWith("sunlight_")) return "ضوء الشمس";
        if (id.startsWith("solar_") || id.startsWith("redSun_") || id.startsWith("maghrib_solar_")) return "مواقيت شمسية";
        if (id.startsWith("habit_")) return "عادات اليوم";
        switch (kind != null ? kind : "") {
            case "water":
                return "ترطيب يومي";
            case "medication":
                return "العلاجات والأدوية";
            case "charge":
                return "حماية البطارية";
            case "prayer":
                return "مواقيت الصلاة";
            case "event":
            case "calendar":
                return "تقويم Google";
            case "task":
                return "مهام اليوم";
            case "habit":
                return "عادات اليوم";
            default:
                return "إيقاع اليوم";
        }
    }

    static String doneLabel(String kind) {
        if ("water".equals(kind)) return "💧 شربت كوب ماء";
        if ("medication".equals(kind)) return "💊 أخذت الجرعة";
        if ("charge".equals(kind)) return "🔋 فصلت الشاحن";
        return "✓ تم";
    }

    static int parseHex(String hex, int fallback) {
        try {
            return hex == null || hex.isEmpty() ? fallback : (0xFF000000 | Color.parseColor(hex));
        } catch (Exception e) {
            return fallback;
        }
    }

    /** Keeps the card centred when it fits and scrolls it when a long body or large font does not. */
    static View scrollable(Context context, View card) {
        ScrollView scroll = new ScrollView(context);
        scroll.setFillViewport(true);
        FrameLayout holder = new FrameLayout(context);
        holder.addView(card);
        scroll.addView(holder, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        return scroll;
    }

    /**
     * Fused sun-habit card background: two right triangles split along the 135° diagonal
     * (habit colour top-start, sun-session colour bottom-end) under a dark AMOLED scrim so Arabic RTL text stays crisp.
     */
    static final class FusionTrianglesDrawable extends Drawable {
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
}
