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

/** Rows of the Remaining Day widget: live-filtered until sleep with active "الآن" highlight. */
final class RemainingListFactory implements RemoteViewsService.RemoteViewsFactory {
    static final class Row {
        String id;
        String kind;
        String title;
        String emoji = "";
        String emojiKey = "";
        String time = "";
        String deepLink;
        boolean active;
        boolean done;
    }

    private final Context context;
    private final List<Row> rows = new ArrayList<>();
    private WidgetThemeBinder theme = new WidgetThemeBinder(false);

    RemainingListFactory(Context context) {
        this.context = context;
    }

    static List<Row> select(JSONObject snap, long nowMs, boolean stale) {
        List<Row> out = new ArrayList<>();
        if (snap == null || stale) return out;
        JSONArray timeline = snap.optJSONArray("timeline");
        if (timeline == null) return out;
        long sleepEpochMs = snap.optLong("sleepEpochMs");
        for (int i = 0; i < timeline.length(); i++) {
            JSONObject item = timeline.optJSONObject(i);
            if (item == null) continue;
            long start = item.optLong("startEpochMs");
            long end = item.optLong("endEpochMs");
            if (end <= nowMs) continue;
            if (sleepEpochMs > 0 && start > sleepEpochMs) continue;
            Row row = new Row();
            row.id = item.optString("id");
            row.kind = item.optString("kind");
            row.emoji = item.optString("emoji");
            row.emojiKey = item.optString("emojiKey");
            row.title = item.optString("title");
            row.time = WidgetThemeBinder.time(item.optString("time12h"));
            row.active = start <= nowMs && nowMs < end;
            row.done = item.optBoolean("completed");
            row.deepLink = resolveDeepLink(row.kind, row.id);
            out.add(row);
        }
        return out;
    }

    private static String resolveDeepLink(String kind, String id) {
        if ("habit".equals(kind)) return "open_habits";
        if ("task".equals(kind)) {
            String taskId = id.startsWith("task_") ? id.substring(5) : id;
            return taskId.isEmpty() ? "open_schedule" : "open_task_" + taskId;
        }
        return "open_schedule";
    }

    @Override
    public void onDataSetChanged() {
        JSONObject snap = WidgetStore.snapshot(context);
        theme = new WidgetThemeBinder(WidgetStore.isSun(snap));
        rows.clear();
        rows.addAll(select(snap, System.currentTimeMillis(), snap != null && WidgetStore.isStaleDay(snap)));
    }

    @Override
    public RemoteViews getViewAt(int position) {
        if (position < 0 || position >= rows.size()) {
            return new RemoteViews(context.getPackageName(), R.layout.widget_row_remaining);
        }
        Row row = rows.get(position);
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_row_remaining);
        boolean hl = row.active && !row.done;
        int nodeRes = hl ? R.drawable.widget_mask_node_glow
                : (row.done ? R.drawable.widget_mask_node_hollow : R.drawable.widget_mask_node);
        views.setImageViewResource(R.id.row_node, nodeRes);
        views.setInt(R.id.row_node, "setColorFilter", theme.node(row.kind, hl, row.done));
        views.setInt(R.id.row_line_top, "setBackgroundColor", theme.line);
        views.setInt(R.id.row_line_bottom, "setBackgroundColor", theme.line);
        views.setViewVisibility(R.id.row_line_top, position == 0 ? View.INVISIBLE : View.VISIBLE);
        views.setViewVisibility(R.id.row_line_bottom, position == rows.size() - 1 ? View.INVISIBLE : View.VISIBLE);
        WidgetThemeBinder.background(views, R.id.row_card, hl ? theme.rowCard(true) : 0);
        WidgetThemeBinder.background(views, R.id.row_badge, theme.glowPill());
        WidgetThemeBinder.text(views, R.id.row_badge, "الآن", theme.accent);
        views.setViewVisibility(R.id.row_badge, hl ? View.VISIBLE : View.GONE);
        boolean image = WidgetEmojiRenderer.bind(context, views, R.id.row_emoji_img, 0,
                row.emojiKey, row.emoji, 18, row.done);
        WidgetThemeBinder.text(views, R.id.row_title, WidgetEmojiRenderer.title(image, row.emoji, row.title),
                row.done ? theme.muted : theme.text);
        WidgetThemeBinder.strike(views, R.id.row_title, row.done);
        WidgetThemeBinder.text(views, R.id.row_time, row.time, hl ? theme.accent : theme.muted);
        views.setViewVisibility(R.id.row_time, row.time.isEmpty() ? View.GONE : View.VISIBLE);

        Intent open = new Intent()
                .putExtra(WidgetActionReceiver.EXTRA_OP, "open")
                .putExtra(WidgetActionReceiver.EXTRA_DEEP_LINK, row.deepLink);
        views.setOnClickFillInIntent(R.id.row_root, open);
        return views;
    }

    @Override
    public long getItemId(int position) {
        if (position < 0 || position >= rows.size()) return position;
        return rows.get(position).id.hashCode();
    }

    @Override
    public int getCount() {
        return rows.size();
    }

    @Override
    public int getViewTypeCount() {
        return 1;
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
