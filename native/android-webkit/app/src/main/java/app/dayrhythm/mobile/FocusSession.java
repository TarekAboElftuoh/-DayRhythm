package app.dayrhythm.mobile;

import org.json.JSONException;
import org.json.JSONObject;

/** Validated projection of the WebView's focusSession. Durations stay precise across pauses. */
final class FocusSession {
    static final String PAUSE = "focus_pause";
    static final String RESUME = "focus_resume";
    static final String EXTEND = "focus_extend_5";
    static final String COMPLETE = "focus_complete";
    private static final long MINUTE = 60_000L;
    private static final long LIMIT = 1440 * MINUTE;
    private static final String CONTROLS = "[\\p{Cntrl}\\u2028-\\u202E\\u2066-\\u2069]";

    final String id, title, phase;
    final long started, updated, end, planned, elapsed;

    private FocusSession(String id, String title, String phase, long started, long updated,
            long end, long planned, long elapsed) {
        this.id = id;
        this.title = title;
        this.phase = phase;
        this.started = started;
        this.updated = updated;
        this.end = end;
        this.planned = planned;
        this.elapsed = elapsed;
    }

    private static String identifier(Object raw) {
        if (!(raw instanceof String)) return "";
        String s = (String) raw;
        return s.length() <= 512 && !s.trim().isEmpty() && !"null".equals(s)
                && !s.matches("(?s).*" + CONTROLS + ".*") ? s : "";
    }

    private static long duration(Object value) {
        if (!(value instanceof Number)) return -1;
        double minutes = ((Number) value).doubleValue();
        return minutes >= 0 && minutes <= LIMIT / MINUTE ? Math.round(minutes * MINUTE) : -1;
    }

    private static long epoch(Object raw) {
        if (!(raw instanceof Long || raw instanceof Integer)) return 0;
        long ms = ((Number) raw).longValue();
        return ms >= 946684800000L && ms < 253402300800000L ? ms : 0;
    }

    static FocusSession parse(JSONObject o, long now) {
        if (o == null || !(o.opt("title") instanceof String)) return null;
        String id = identifier(o.opt("id"));
        String title = o.optString("title");
        if (id.isEmpty() || title.length() > 512) return null;
        title = title.replaceAll(CONTROLS, " ").trim();
        if (title.isEmpty()) title = "تركيز";
        if (o.has("block")) {
            JSONObject block = o.optJSONObject("block");
            if (block == null || identifier(block.opt("blockId")).isEmpty()
                    || identifier(block.opt("dateKey")).isEmpty()) return null;
        }
        long start = epoch(o.opt("startedAtMs")), update = epoch(o.opt("updatedAtMs"));
        long plan = duration(o.opt("plannedMinutes")), elapsed = duration(o.opt("elapsedMinutes"));
        if (start == 0 || update < start || update > now || plan < MINUTE || elapsed < 0) return null;
        long end = epoch(o.opt("endsAtMs"));
        String phase = identifier(o.opt("phase"));
        switch (phase) {
            case "running":
                if (end <= update || end - update > plan || elapsed > plan) return null;
                break;
            case "paused":
                if (o.opt("endsAtMs") != JSONObject.NULL || elapsed >= plan) return null;
                break;
            case "finished":
                if (end < start || end > now) return null;
                break;
            default:
                return null;
        }
        return new FocusSession(id, title, phase, start, update, end, plan, elapsed);
    }

    String serialize() throws JSONException {
        return new JSONObject().put("id", id).put("title", title).put("phase", phase)
                .put("startedAtMs", started).put("updatedAtMs", updated)
                .put("endsAtMs", paused() ? JSONObject.NULL : end)
                .put("plannedMinutes", (double) planned / MINUTE)
                .put("elapsedMinutes", (double) elapsed / MINUTE).toString();
    }

    boolean paused() {
        return "paused".equals(phase);
    }

    boolean active(long now) {
        return paused() || ("running".equals(phase) && end > now);
    }

    boolean canExtend() {
        return planned <= LIMIT - 5 * MINUTE;
    }

    private long elapsedAt(long now) {
        return paused() ? elapsed : Math.max(elapsed, planned - (end - now));
    }

    String summary(long now) {
        return (paused() ? "متوقف مؤقتًا" : "تركيز") + " · \u2066" + elapsedAt(now) / MINUTE
                + " / " + planned / MINUTE + "\u2069 د";
    }

    // Exclude updatedAtMs and ticking elapsed time from notification and PendingIntent identity.
    String revision() {
        return started + "/" + end + "/" + planned + "/" + (paused() ? elapsed : 0) + "/" + id;
    }

    FocusSession apply(String action, long now) {
        if (!active(now) || now < updated || epoch(now) == 0 || action == null) return null;
        long used = elapsedAt(now);
        switch (action) {
            case PAUSE:
                if (paused() || used >= planned) return null;
                return new FocusSession(id, title, "paused", started, now, 0, planned, used);
            case RESUME:
                if (!paused()) return null;
                return new FocusSession(id, title, "running", started, now, now + (planned - used), planned, used);
            case EXTEND:
                if (!canExtend()) return null;
                return new FocusSession(id, title, phase, started, now, paused() ? 0 : end + 5 * MINUTE,
                        planned + 5 * MINUTE, used);
            case COMPLETE:
                return new FocusSession(id, title, "finished", started, now, now, planned, used);
            default:
                return null;
        }
    }
}
