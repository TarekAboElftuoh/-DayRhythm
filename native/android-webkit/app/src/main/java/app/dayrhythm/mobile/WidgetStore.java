package app.dayrhythm.mobile;
import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONObject;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;
/** Cached WidgetSnapshotV1, per-widget config, optimistic toggles and the pending-action queue. */
final class WidgetStore {
    static final long DAY_MS = 86_400_000L;
    static final String MODE_TODAY = "today";
    static final String MODE_SINGLE = "single";
    static final String MODE_HIGH = "high";
    private static final String PREFS = "dayrhythm_widgets";
    private static final String KEY_SNAPSHOT = "snapshot";
    private static final String KEY_QUEUE = "queue";
    private static final String KEY_DONE_HERE = "done_here";

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static synchronized JSONObject snapshot(Context c) {
        try {
            return new JSONObject(prefs(c).getString(KEY_SNAPSHOT, ""));
        } catch (Exception e) {
            return null;
        }
    }

    /** Taps the page has not acked yet are re-applied, so a push that raced a tap cannot undo it. */
    static synchronized void saveSnapshot(Context c, String json) {
        try {
            JSONObject snap = new JSONObject(json);
            if (snap.optInt("v") != 1) return;
            JSONArray queue = queue(c);
            for (int i = 0; i < queue.length(); i++) patch(snap, queue.getJSONObject(i));
            prefs(c).edit().putString(KEY_SNAPSHOT, snap.toString()).apply();
        } catch (Exception ignored) {
        }
    }

    // Per-widget config
    static String mode(Context c, int widgetId) {
        return prefs(c).getString("mode_" + widgetId, MODE_TODAY);
    }
    static String taskId(Context c, int widgetId) {
        return prefs(c).getString("task_" + widgetId, "");
    }
    static void saveConfig(Context c, int widgetId, String mode, String taskId) {
        prefs(c).edit().putString("mode_" + widgetId, mode).putString("task_" + widgetId, taskId).apply();
    }
    static void clearConfig(Context c, int widgetId) {
        prefs(c).edit().remove("mode_" + widgetId).remove("task_" + widgetId).apply();
    }

    // ── Theme + day rollover ────────────────────────────────────────────────────────
    /** The pushed theme (it carries any manual override) holds until the next sunrise/maghrib. */
    static boolean isSun(JSONObject s) {
        if (s == null) return false;
        boolean pushed = "sun".equals(s.optString("theme"));
        long sunrise = s.optLong("sunriseEpochMs");
        long maghrib = s.optLong("maghribEpochMs");
        if (!s.optBoolean("autoSun") || sunrise <= 0 || maghrib <= sunrise) return pushed;
        long now = System.currentTimeMillis();
        long generated = s.optLong("generatedAtMs");
        long boundary = Math.min(nextDaily(sunrise, generated), nextDaily(maghrib, generated));
        return now < boundary ? pushed : Math.floorMod(now - sunrise, DAY_MS) < maghrib - sunrise;
    }
    /** First instant after {@code after} with the same time of day as {@code epoch}. */
    static long nextDaily(long epoch, long after) {
        return after + DAY_MS - Math.floorMod(after - epoch, DAY_MS);
    }

    static boolean isStaleDay(JSONObject s) {
        try {
            return !LocalDate.now(ZoneId.of(s.getString("timeZone"))).toString().equals(s.optString("todayIso"));
        } catch (Exception e) {
            return false;
        }
    }

    /** Tasks ticked from a widget today stay listed (struck through) until the day rolls over. */
    static boolean wasDoneHere(Context c, JSONObject snap, String taskId) {
        return prefs(c).getStringSet(KEY_DONE_HERE, new HashSet<>()).contains(snap.optString("todayIso") + "|" + taskId);
    }

    private static void rememberDone(Context c, String day, String taskId) {
        Set<String> next = new HashSet<>();
        for (String entry : prefs(c).getStringSet(KEY_DONE_HERE, new HashSet<>())) {
            if (entry.startsWith(day + "|")) next.add(entry);
        }
        next.add(day + "|" + taskId);
        prefs(c).edit().putStringSet(KEY_DONE_HERE, next).apply();
    }

    // ── Optimistic toggle + queue ───────────────────────────────────────────────────
    /** Flips the cached item and queues the new state: -1 unknown item, 0 unchecked, 1 completed. */
    static synchronized int toggle(Context c, String kind, String taskId, String subtaskId, String habitId) {
        try {
            JSONObject snap = snapshot(c);
            if (snap == null) return -1;
            JSONObject action = new JSONObject();
            action.put("actionId", UUID.randomUUID().toString()).put("kind", kind);
            // Absent ids are left out: the page rejects entries holding null.
            if (taskId != null) action.put("taskId", taskId);
            if (subtaskId != null) action.put("subtaskId", subtaskId);
            if ("toggle_habit".equals(kind) && habitId != null) {
                if (isStaleDay(snap)) return -1;
                action.put("habitId", habitId).put("dateKey", snap.getString("todayIso"));
            }
            JSONObject item = target(snap, action);
            if (item == null) return -1;
            boolean completed = "toggle_habit".equals(kind) ? !HabitsListFactory.done(item)
                    : !item.optBoolean("toggle_subtask".equals(kind) ? "done" : "completed");
            action.put("completed", completed).put("timestampMs", System.currentTimeMillis());
            patch(snap, action);
            JSONArray next = without(queue(c), key(action), true);
            next.put(action);
            if ("toggle_task".equals(kind) && completed) rememberDone(c, snap.optString("todayIso"), taskId);
            prefs(c).edit().putString(KEY_SNAPSHOT, snap.toString()).putString(KEY_QUEUE, next.toString()).apply();
            return completed ? 1 : 0;
        } catch (Exception e) {
            return -1;
        }
    }

    static synchronized void hold(Context c, String key, long untilMs) {
        WidgetHolds.put(prefs(c), key, untilMs);
    }
    static boolean isHeld(Context c, String key) {
        return WidgetHolds.active(prefs(c), key);
    }

    /** Not synchronized: the widget refresh it ends with must run outside the store lock. */
    static boolean enqueueAddTask(Context c, String title) {
        return WidgetQuickAdd.add(c, title);
    }

    static synchronized void append(Context c, JSONObject action) throws org.json.JSONException {
        // De-duplicated by actionId only: every add_task shares one target key.
        JSONArray next = without(queue(c), action.optString("actionId"), false);
        next.put(action);
        SharedPreferences.Editor edit = prefs(c).edit().putString(KEY_QUEUE, next.toString());
        JSONObject snap = snapshot(c);
        if (snap != null) {
            patch(snap, action);
            edit.putString(KEY_SNAPSHOT, snap.toString());
        }
        edit.apply();
    }

    /** A peek, not a drain: entries leave on ack. One subtask tick per task per read, because the
     *  page builds each patch from the same task copy and a second one would undo the first. */
    static synchronized String consumeJson(Context c) {
        JSONArray queue = queue(c);
        JSONArray out = new JSONArray();
        Set<String> subtaskParents = new HashSet<>();
        Set<String> unborn = new HashSet<>();
        for (int i = 0; i < queue.length(); i++) {
            JSONObject a = queue.optJSONObject(i);
            if (a == null || HealthActions.expired(c, a)) continue;
            // A tick on a task the page has not created yet waits for the read after its add is acked.
            if (WidgetQuickAdd.creates(a)) unborn.add(WidgetQuickAdd.taskId(a.optString("actionId")));
            else if (unborn.contains(a.optString("taskId"))) continue;
            if ("toggle_subtask".equals(a.optString("kind")) && !subtaskParents.add(a.optString("taskId"))) continue;
            out.put(a);
        }
        return out.toString();
    }
    static synchronized void ack(Context c, String actionId) {
        prefs(c).edit().putString(KEY_QUEUE, without(queue(c), actionId, false).toString()).apply();
    }
    static synchronized JSONArray queue(Context c) {
        try {
            return new JSONArray(prefs(c).getString(KEY_QUEUE, "[]"));
        } catch (Exception e) {
            return new JSONArray();
        }
    }
    private static String key(JSONObject a) {
        return a.optString("kind") + "|" + a.optString("taskId") + "|" + a.optString("subtaskId") + "|" + a.optString("habitId")
                + "|" + a.optString("dateKey");
    }
    private static JSONArray without(JSONArray queue, String match, boolean byTarget) {
        JSONArray next = new JSONArray();
        for (int i = 0; i < queue.length(); i++) {
            JSONObject a = queue.optJSONObject(i);
            if (a != null && !match.equals(byTarget ? key(a) : a.optString("actionId"))) next.put(a);
        }
        return next;
    }
    static JSONObject find(JSONArray items, String id) {
        for (int i = 0; items != null && i < items.length(); i++) {
            JSONObject item = items.optJSONObject(i);
            if (item != null && item.optString("id").equals(id)) return item;
        }
        return null;
    }
    private static JSONObject target(JSONObject snap, JSONObject a) {
        String kind = a.optString("kind");
        if ("toggle_habit".equals(kind)) {
            if (a.has("dateKey") && !a.optString("dateKey").equals(snap.optString("todayIso"))) return null;
            JSONObject h = find(snap.optJSONArray("habits"), a.optString("habitId"));
            return h != null && HabitsListFactory.status(h).isEmpty() ? h : null;
        }
        JSONObject task = find(snap.optJSONArray("tasks"), a.optString("taskId"));
        if (task == null || !"toggle_subtask".equals(kind)) return task;
        return find(task.optJSONArray("subtasks"), a.optString("subtaskId"));
    }

    private static void patch(JSONObject snap, JSONObject a) throws org.json.JSONException {
        if (WidgetQuickAdd.creates(a)) {
            WidgetQuickAdd.insert(snap, a);
            return;
        }
        JSONObject item = target(snap, a);
        if (item == null) return;
        String kind = a.optString("kind");
        boolean completed = a.optBoolean("completed");
        boolean subtask = "toggle_subtask".equals(kind);
        item.put(subtask ? "done" : "completed", completed);
        if ("toggle_habit".equals(kind)) item.put("state", completed ? "done" : "due");
        if (!subtask) {
            String tlId = "toggle_habit".equals(kind) ? "habit_" + a.optString("habitId")
                    : "toggle_task".equals(kind) ? "task_" + a.optString("taskId") : null;
            JSONObject tl = tlId == null ? null : find(snap.optJSONArray("timeline"), tlId);
            if (tl != null) tl.put("completed", completed);
            return;
        }
        JSONObject task = find(snap.optJSONArray("tasks"), a.optString("taskId"));
        JSONArray subs = task.getJSONArray("subtasks");
        int done = 0;
        for (int i = 0; i < subs.length(); i++) if (subs.getJSONObject(i).optBoolean("done")) done++;
        task.put("doneSubtasks", done);
    }
}
