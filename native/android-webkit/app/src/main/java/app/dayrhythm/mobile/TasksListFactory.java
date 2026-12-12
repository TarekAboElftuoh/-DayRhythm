package app.dayrhythm.mobile;

import android.content.Context;
import android.content.Intent;
import android.view.View;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/** Rows of the Tasks widget: today (with subtasks), one pinned task, or high priority. */
final class TasksListFactory implements RemoteViewsService.RemoteViewsFactory {
    private static final class Row {
        String taskId;
        String subtaskId;
        String title;
        String emoji = "";
        String emojiKey = "";
        String time = "";
        String priority = "";
        boolean done;
        boolean lastSub;
        boolean held;
    }

    private final Context context;
    private final int widgetId;
    private final List<Row> rows = new ArrayList<>();
    private WidgetThemeBinder theme = new WidgetThemeBinder(false);

    TasksListFactory(Context context, int widgetId) {
        this.context = context;
        this.widgetId = widgetId;
    }

    /** The tasks this widget shows, open ones first, completed ones kept at the bottom. */
    static List<JSONObject> select(Context context, JSONObject snap, int widgetId) {
        List<JSONObject> open = new ArrayList<>();
        List<JSONObject> done = new ArrayList<>();
        if (snap == null) return open;
        String mode = WidgetStore.mode(context, widgetId);
        boolean single = WidgetStore.MODE_SINGLE.equals(mode);
        boolean stale = WidgetStore.isStaleDay(snap);
        JSONArray tasks = snap.optJSONArray("tasks");
        for (int i = 0; tasks != null && i < tasks.length(); i++) {
            JSONObject t = tasks.optJSONObject(i);
            if (t == null) continue;
            String id = t.optString("id");
            boolean completed = t.optBoolean("completed");
            boolean include;
            if (single) {
                include = id.equals(WidgetStore.taskId(context, widgetId));
            } else if (WidgetStore.MODE_HIGH.equals(mode)) {
                include = "high".equals(t.optString("priority"))
                        && (!completed || (!stale && WidgetStore.wasDoneHere(context, snap, id)));
            } else {
                include = t.optBoolean("isToday") && !(completed && stale);
            }
            // A just-completed task keeps its place until its hold expires.
            if (include) (completed && !held(context, id, null) ? done : open).add(t);
        }
        open.addAll(done);
        return open;
    }

    private static boolean held(Context context, String taskId, String subtaskId) {
        String op = subtaskId == null ? "toggle_task" : "toggle_subtask";
        return WidgetStore.isHeld(context, WidgetHolds.key(op, taskId, subtaskId, null));
    }

    @Override
    public void onDataSetChanged() {
        JSONObject snap = WidgetStore.snapshot(context);
        theme = new WidgetThemeBinder(WidgetStore.isSun(snap));
        rows.clear();
        boolean withSubtasks = !WidgetStore.MODE_HIGH.equals(WidgetStore.mode(context, widgetId));
        for (JSONObject task : select(context, snap, widgetId)) {
            Row row = new Row();
            row.taskId = task.optString("id");
            row.emoji = task.optString("emoji");
            row.emojiKey = task.optString("emojiKey");
            row.title = task.optString("title");
            row.time = WidgetThemeBinder.time(task.optString("time12h"));
            row.priority = task.optString("priority");
            row.done = task.optBoolean("completed");
            row.held = row.done && held(context, row.taskId, null);
            rows.add(row);
            if (withSubtasks) addSubtasks(row.taskId, task.optJSONArray("subtasks"));
        }
    }

    private void addSubtasks(String taskId, JSONArray subtasks) {
        int start = rows.size();
        List<Row> done = new ArrayList<>();
        for (int i = 0; subtasks != null && i < subtasks.length(); i++) {
            JSONObject s = subtasks.optJSONObject(i);
            if (s == null) continue;
            Row row = new Row();
            row.taskId = taskId;
            row.subtaskId = s.optString("id");
            row.title = s.optString("title");
            row.done = s.optBoolean("done");
            row.held = row.done && held(context, taskId, row.subtaskId);
            if (row.done && !row.held) done.add(row);
            else rows.add(row);
        }
        rows.addAll(done);
        if (rows.size() > start) rows.get(rows.size() - 1).lastSub = true;
    }

    @Override
    public RemoteViews getViewAt(int position) {
        if (position < 0 || position >= rows.size()) {
            return new RemoteViews(context.getPackageName(), R.layout.widget_row_task);
        }
        Row row = rows.get(position);
        boolean sub = row.subtaskId != null;
        RemoteViews views = new RemoteViews(context.getPackageName(),
                sub ? R.layout.widget_row_subtask : R.layout.widget_row_task);
        views.setImageViewResource(R.id.row_check, theme.checkIcon(row.done));
        views.setContentDescription(R.id.row_check_hit, WidgetThemeBinder.toggleDescription(row.title, row.done));
        views.setContentDescription(R.id.row_body_hit, (sub ? "فتح المهمة الفرعية: " : "فتح المهمة: ") + row.title);
        boolean image = !sub && WidgetEmojiRenderer.bind(context, views, R.id.row_emoji_img, 0,
                row.emojiKey, row.emoji, 16, row.done);
        WidgetThemeBinder.text(views, R.id.row_title, WidgetEmojiRenderer.title(image, row.emoji, row.title),
                row.done ? theme.dim : theme.text);
        WidgetThemeBinder.strike(views, R.id.row_title, row.done);
        if (sub) {
            WidgetThemeBinder.background(views, R.id.row_body_hit, row.held ? theme.rowCard(true) : 0);
            views.setInt(R.id.row_thread_top, "setColorFilter", theme.line);
            views.setInt(R.id.row_thread_bottom, "setColorFilter", theme.line);
            views.setInt(R.id.row_elbow, "setColorFilter", theme.line);
            views.setViewVisibility(R.id.row_thread_bottom, row.lastSub ? View.INVISIBLE : View.VISIBLE);
        } else {
            WidgetThemeBinder.background(views, R.id.row_card, theme.rowCard(row.held));
            views.setInt(R.id.row_rail, "setColorFilter", theme.prio(row.priority));
            views.setInt(R.id.row_rail, "setImageAlpha", row.done ? 77 : 255);
            WidgetThemeBinder.text(views, R.id.row_time, row.time, row.done ? theme.dimMuted : theme.muted);
            views.setViewVisibility(R.id.row_time, row.time.isEmpty() ? View.GONE : View.VISIBLE);
        }
        views.setOnClickFillInIntent(R.id.row_check_hit, fill(row, sub ? "toggle_subtask" : "toggle_task"));
        views.setOnClickFillInIntent(R.id.row_body_hit, fill(row, "open"));
        return views;
    }

    private static Intent fill(Row row, String op) {
        Intent intent = new Intent()
                .putExtra(WidgetActionReceiver.EXTRA_OP, op)
                .putExtra(WidgetActionReceiver.EXTRA_TASK_ID, row.taskId);
        if (row.subtaskId != null) intent.putExtra(WidgetActionReceiver.EXTRA_SUBTASK_ID, row.subtaskId);
        return intent;
    }

    @Override
    public long getItemId(int position) {
        if (position < 0 || position >= rows.size()) return position;
        Row row = rows.get(position);
        return (row.taskId + "/" + row.subtaskId).hashCode();
    }

    @Override
    public int getCount() {
        return rows.size();
    }

    @Override
    public int getViewTypeCount() {
        return 2;
    }

    @Override
    public boolean hasStableIds() {
        return true;
    }

    @Override
    public RemoteViews getLoadingView() {
        return null;
    }

    @Override
    public void onCreate() {
    }

    @Override
    public void onDestroy() {
        rows.clear();
    }
}
