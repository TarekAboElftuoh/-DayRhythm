package app.dayrhythm.mobile;

import android.content.Context;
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
}
