package app.dayrhythm.mobile;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.UUID;

/** The overlay's add_task action: validation, queueing and the optimistic widget row. */
final class WidgetQuickAdd {
    static final String KIND = "add_task";
    private static final int MAX_TITLE = 200;

    private WidgetQuickAdd() {
    }

    static boolean add(Context c, String title) {
        return add(c, "w-" + UUID.randomUUID(), title, System.currentTimeMillis());
    }

    /** Both kinds make a task row. */
    static boolean creates(JSONObject action) {
        String kind = action.optString("kind");
        return KIND.equals(kind) || "capture_task".equals(kind);
    }

    private static boolean add(Context c, String actionId, String rawTitle, long timestampMs) {
        String title = rawTitle == null ? "" : rawTitle.trim();
        if (actionId.trim().isEmpty() || title.isEmpty() || title.length() > MAX_TITLE) return false;
        try {
            WidgetStore.append(c, new JSONObject().put("actionId", actionId).put("kind", KIND)
                    .put("title", title).put("timestampMs", timestampMs));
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

    /** The id the page gives this task (widgetActionValidation.ts), so both sides converge on one row. */
    static String taskId(String actionId) {
        String safe = actionId.replaceAll("[^a-zA-Z0-9_-]", "");
        return "t_w_" + safe.substring(0, Math.min(32, safe.length()));
    }

    /** Also run on every snapshot push, so a not-yet-applied task does not vanish. */
    static void insert(JSONObject snap, JSONObject action) throws JSONException {
        JSONArray tasks = snap.optJSONArray("tasks");
        if (tasks == null) {
            tasks = new JSONArray();
            snap.put("tasks", tasks);
        }
        String id = taskId(action.optString("actionId"));
        if (WidgetStore.find(tasks, id) != null) return;
        tasks.put(new JSONObject().put("id", id).put("title", action.optString("title", action.optString("text")))
                .put("completed", false).put("priority", action.optString("priority", "medium")).put("isToday", true)
                .put("subtasks", new JSONArray()));
    }
}
