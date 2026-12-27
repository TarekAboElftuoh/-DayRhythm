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

/** Due habits first, then neutral days and finally completed habits. */
final class HabitsListFactory implements RemoteViewsService.RemoteViewsFactory {
    private static final class Row {
        String habitId;
        String emoji = "";
        String emojiKey = "";
        String title;
        String time = "";
        boolean stale;
        boolean neutral;
        boolean done;
        boolean held;
    }

    private final Context context;
    private final List<Row> rows = new ArrayList<>();
    private WidgetThemeBinder theme = new WidgetThemeBinder(false);

    HabitsListFactory(Context context) {
        this.context = context;
    }

    static boolean done(JSONObject habit) {
        Object state = habit.opt("state");
        if ("done".equals(state)) return true;
        if ("due".equals(state) || !status(habit).isEmpty()) return false;
        return habit.optBoolean("completed"); // Legacy snapshots.
    }

    static String status(JSONObject habit) {
        Object state = habit.opt("state");
        if ("paused".equals(state)) return "متوقفة مؤقتًا";
        if ("skipped".equals(state)) return "تم التخطي";
        return "";
    }

    /** A just-completed habit keeps its place until its hold expires. */
    static List<JSONObject> select(Context context, JSONObject snap) {
        List<JSONObject> open = new ArrayList<>();
        List<JSONObject> neutral = new ArrayList<>();
        List<JSONObject> done = new ArrayList<>();
        JSONArray habits = snap == null ? null : snap.optJSONArray("habits");
        for (int i = 0; habits != null && i < habits.length(); i++) {
            JSONObject h = habits.optJSONObject(i);
            if (h == null) continue;
            if (!status(h).isEmpty()) {
                neutral.add(h);
                continue;
            }
            boolean settled = done(h) && !held(context, h.optString("id"));
            (settled ? done : open).add(h);
        }
        open.addAll(neutral);
        open.addAll(done);
        return open;
    }

    static boolean held(Context context, String habitId) {
        return WidgetStore.isHeld(context, WidgetHolds.key("toggle_habit", null, null, habitId));
    }

    @Override
    public void onDataSetChanged() {
        JSONObject snap = WidgetStore.snapshot(context);
        theme = new WidgetThemeBinder(WidgetStore.isSun(snap));
        rows.clear();
        for (JSONObject habit : select(context, snap)) {
            Row row = new Row();
            row.habitId = habit.optString("id");
            row.emoji = habit.optString("emoji").trim();
            row.emojiKey = habit.optString("emojiKey");
            row.title = habit.optString("title");
            String label = status(habit);
            row.neutral = !label.isEmpty();
            row.time = row.neutral ? label : WidgetThemeBinder.time(habit.optString("time12h"));
            row.stale = WidgetStore.isStaleDay(snap);
            row.done = done(habit) && (!row.stale || held(context, row.habitId));
            row.held = row.done && held(context, row.habitId);
            rows.add(row);
        }
    }

    @Override
    public RemoteViews getViewAt(int position) {
        if (position < 0 || position >= rows.size()) {
            return new RemoteViews(context.getPackageName(), R.layout.widget_row_habit);
        }
        Row row = rows.get(position);
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_row_habit);
        WidgetThemeBinder.background(views, R.id.row_card, theme.rowCard(row.held));
        views.setViewVisibility(R.id.row_check_hit, row.neutral ? View.GONE : View.VISIBLE);
        views.setImageViewResource(R.id.row_check, theme.checkIcon(row.done));
        views.setContentDescription(R.id.row_check_hit, WidgetThemeBinder.toggleDescription(row.title, row.done));
        boolean hasEmoji = !row.emoji.isEmpty() || !row.emojiKey.isEmpty();
        views.setViewVisibility(R.id.row_squircle, hasEmoji ? View.VISIBLE : View.GONE);
        if (hasEmoji) {
            WidgetThemeBinder.background(views, R.id.row_squircle, theme.squircle(row.done));
            WidgetEmojiRenderer.bind(context, views, R.id.row_emoji_img, R.id.row_emoji,
                    row.emojiKey, row.emoji, 18, row.done);
        }
        WidgetThemeBinder.text(views, R.id.row_title, row.title, row.done ? theme.dim : theme.text);
        WidgetThemeBinder.strike(views, R.id.row_title, row.done);
        WidgetThemeBinder.text(views, R.id.row_time, row.time, row.done ? theme.dimMuted : theme.muted);
        views.setViewVisibility(R.id.row_time, row.time.isEmpty() ? View.GONE : View.VISIBLE);

        Intent toggle = new Intent()
                .putExtra(WidgetActionReceiver.EXTRA_OP, "toggle_habit")
                .putExtra(WidgetActionReceiver.EXTRA_HABIT_ID, row.habitId);
        Intent open = new Intent()
                .putExtra(WidgetActionReceiver.EXTRA_OP, "open")
                .putExtra(WidgetActionReceiver.EXTRA_DEEP_LINK, "open_habits");
        views.setOnClickFillInIntent(R.id.row_check_hit, row.neutral || row.stale ? open : toggle);
        views.setOnClickFillInIntent(R.id.row_body_hit, open);
        return views;
    }

    @Override
    public long getItemId(int position) {
        if (position < 0 || position >= rows.size()) return position;
        return rows.get(position).habitId.hashCode();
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
