package app.dayrhythm.mobile;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.UUID;

/** Builds the 2A0 quick actions and puts them on the widget queue the page drains. */
final class QuickActions {
    static final int MAX_TEXT = 200;
    private static final int MAX_RAW = 4000;
    private static final int MAX_PENDING_CAPTURES = 50;

    private QuickActions() {
    }

    /** One plain line, at most 200 UTF-16 units: no control or bidi-override characters. */
    static String clean(CharSequence raw) {
        if (raw == null) return "";
        CharSequence in = raw.subSequence(0, Math.min(raw.length(), MAX_RAW));
        StringBuilder out = new StringBuilder();
        boolean space = false;
        for (int i = 0; i < in.length(); ) {
            int cp = Character.codePointAt(in, i);
            i += Character.charCount(cp);
            if (Character.isWhitespace(cp) || Character.isSpaceChar(cp) || Character.isISOControl(cp)) {
                space = out.length() > 0;
                continue;
            }
            if (cp == 0x061C || cp == 0x200E || cp == 0x200F || cp == 0xFEFF || (cp >= 0x202A && cp <= 0x202E)
                    || (cp >= 0x2066 && cp <= 0x2069) || (cp >= 0xD800 && cp <= 0xDFFF)) continue;
            if (out.length() + (space ? 1 : 0) + Character.charCount(cp) > MAX_TEXT) break;
            if (space) out.append(' ');
            out.appendCodePoint(cp);
            space = false;
        }
        return out.toString();
    }

    private static String id(String supplied) {
        return MedicationDose.validId(supplied) && supplied.length() <= 64 ? supplied : "n-" + UUID.randomUUID();
    }

    private static JSONObject base(String kind, String actionId) throws JSONException {
        return new JSONObject().put("actionId", id(actionId)).put("kind", kind)
                .put("timestampMs", System.currentTimeMillis());
    }

    /** Queues, redraws the widgets and pings a live page. */
    static boolean push(Context c, JSONObject action) {
        try {
            WidgetStore.append(c, action);
        } catch (JSONException e) {
            return false;
        }
        WidgetBoundaryScheduler.refreshAll(c);
        MainActivity activity = MainActivity.activeInstance;
        if (activity != null) {
            activity.evaluateJavascriptInWebView("window.dispatchEvent(new Event('dayrhythm:widget-actions'))");
        }
        return true;
    }

    /** focus_toggle or quiet_toggle. */
    static boolean toggle(Context c, String kind, String source) {
        try {
            return push(c, base(kind, null).put("source", source));
        } catch (JSONException e) {
            return false;
        }
    }

    /** Returns the queued actionId, or null. */
    static String water(Context c, String source, String actionId, int cups) {
        try {
            JSONObject a = base("water_add", actionId);
            a.put("source", source).put("cups", Math.max(1, Math.min(10, cups)))
                    .put("waterOpId", a.getString("actionId")).put("dateKey", today(c));
            if (!push(c, a)) return null;
            WaterSnooze.cancel(c);
            return a.getString("actionId");
        } catch (JSONException e) {
            return null;
        }
    }

    static String today(Context c) {
        JSONObject snap = WidgetStore.snapshot(c);
        try {
            return LocalDate.now(ZoneId.of(snap.getString("timeZone"))).toString();
        } catch (Exception e) {
            return LocalDate.now().toString();
        }
    }

    static boolean capture(Context c, CharSequence raw, String source) {
        String text = clean(raw);
        if (text.isEmpty() || pending(c, "capture_task") >= MAX_PENDING_CAPTURES) return false;
        try {
            return push(c, base("capture_task", null).put("source", source).put("text", text));
        } catch (JSONException e) {
            return false;
        }
    }

    private static int pending(Context c, String kind) {
        JSONArray queue = WidgetStore.queue(c);
        int n = 0;
        for (int i = 0; i < queue.length(); i++) {
            JSONObject a = queue.optJSONObject(i);
            if (a != null && kind.equals(a.optString("kind"))) n++;
        }
        return n;
    }

    /** The quick overlay's payload. Only allow-listed fields are copied out of the page's JSON. */
    static boolean fromOverlay(Context c, String json) {
        if (json == null || json.length() > MAX_RAW) return false;
        try {
            JSONObject in = new JSONObject(json);
            String kind = in.optString("kind");
            if ("water_add".equals(kind)) {
                return water(c, "overlay", in.optString("actionId"), in.optInt("cups", 1)) != null;
            }
            if ("med_confirm".equals(kind)) {
                String key = in.optString("occurrenceKey");
                if (!MedicationDose.validId(key)) return false;
                if (in.optBoolean("undo")) return HealthActions.undoDose(c, key);
                return HealthActions.confirm(c, key, in.optLong("earliestSafeDoseAtMs"));
            }
            boolean add = WidgetQuickAdd.KIND.equals(kind);
            if (!add && !"capture_task".equals(kind)) return false;
            String text = clean(in.optString(add ? "title" : "text"));
            if (text.isEmpty()) return false;
            JSONObject a = base(kind, in.optString("actionId")).put(add ? "title" : "text", text);
            if (!add) a.put("source", "overlay");
            String priority = in.optString("priority");
            if ("high".equals(priority) || "medium".equals(priority) || "low".equals(priority)) {
                a.put("priority", priority);
            }
            int minutes = in.optInt("durationMinutes", in.optInt("durationMin"));
            if (minutes >= 1 && minutes <= 480) a.put("durationMin", minutes).put("durationMinutes", minutes);
            return push(c, a);
        } catch (JSONException e) {
            return false;
        }
    }
}
