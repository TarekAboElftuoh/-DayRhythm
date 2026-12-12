package app.dayrhythm.mobile;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONObject;

import java.util.List;

/** Home-screen Tasks widget: header, progress, open count, add button and task list. */
public class TasksWidgetProvider extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        for (int id : appWidgetIds) render(context, manager, id);
        if (appWidgetIds.length > 0) manager.notifyAppWidgetViewDataChanged(appWidgetIds, R.id.widget_list);
        WidgetBoundaryScheduler.rearm(context);
    }

    @Override
    public void onEnabled(Context context) {
        WidgetBoundaryScheduler.refreshAndRearm(context);
    }

    @Override
    public void onDeleted(Context context, int[] appWidgetIds) {
        for (int id : appWidgetIds) WidgetStore.clearConfig(context, id);
        WidgetBoundaryScheduler.refreshAndRearm(context);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        render(context, manager, id);
    }

    static void refresh(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, TasksWidgetProvider.class));
        for (int id : ids) render(context, manager, id);
        if (ids.length > 0) manager.notifyAppWidgetViewDataChanged(ids, R.id.widget_list);
    }

    static RemoteViews buildPreview(Context context, String taskId) {
        JSONObject snap = WidgetStore.snapshot(context);
        WidgetThemeBinder theme = new WidgetThemeBinder(WidgetStore.isSun(snap));
        String title = "مهام اليوم";
        String count = "";
        String empty = snap == null ? "افتح إيقاع اليوم للمزامنة" : "مفيش مهام النهارده";
        boolean hasItems = false;
        int done = 0;
        int total = 0;
        if (snap != null && taskId != null && !taskId.isEmpty()) {
            JSONObject task = WidgetStore.find(snap.optJSONArray("tasks"), taskId);
            if (task != null) {
                title = task.optString("title", title);
                done = task.optInt("doneSubtasks");
                total = task.optInt("totalSubtasks");
                count = total == 0 ? "" : "\u2066" + done + "/" + total + "\u2069";
                empty = "مهمة مثبّتة من إيقاع اليوم";
                hasItems = true;
            }
        } else if (snap != null) {
            List<JSONObject> tasks = TasksListFactory.select(context, snap, AppWidgetManager.INVALID_APPWIDGET_ID);
            total = tasks.size();
            for (JSONObject t : tasks) if (t.optBoolean("completed")) done++;
            count = String.valueOf(total - done);
            if (!tasks.isEmpty()) {
                empty = tasks.get(0).optString("title");
                hasItems = true;
            }
        }
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_tasks);
        bindHeader(views, theme, title, count, done, total, false, snap != null && WidgetStore.isStaleDay(snap));
        WidgetThemeBinder.text(views, R.id.widget_empty, empty, hasItems ? theme.text : theme.muted);
        views.setViewVisibility(R.id.widget_list, View.GONE);
        views.setViewVisibility(R.id.widget_empty, View.VISIBLE);
        return views;
    }

    static void render(Context context, AppWidgetManager manager, int widgetId) {
        JSONObject snap = WidgetStore.snapshot(context);
        WidgetThemeBinder theme = new WidgetThemeBinder(WidgetStore.isSun(snap));
        boolean stale = snap != null && WidgetStore.isStaleDay(snap);
        boolean narrow = WidgetThemeBinder.narrowerThan(manager, widgetId, 210);
        String mode = WidgetStore.mode(context, widgetId);
        List<JSONObject> tasks = TasksListFactory.select(context, snap, widgetId);

        String title = "مهام اليوم";
        String count;
        String empty = "مفيش مهام النهارده";
        String headerLink = null;
        int done = 0;
        int total = 0;
        if (WidgetStore.MODE_SINGLE.equals(mode)) {
            JSONObject task = tasks.isEmpty() ? null : tasks.get(0);
            title = task == null ? "مهمة معيّنة" : task.optString("title");
            done = task == null ? 0 : task.optInt("doneSubtasks");
            total = task == null ? 0 : task.optInt("totalSubtasks");
            count = total == 0 ? "" : "\u2066" + done + "/" + total + "\u2069";
            empty = "المهمة مش موجودة";
            if (task != null) headerLink = "open_task:" + task.optString("id");
        } else {
            if (WidgetStore.MODE_HIGH.equals(mode)) {
                title = "الأولوية العالية";
                empty = "مفيش مهام عالية الأولوية";
            }
            total = tasks.size();
            for (JSONObject task : tasks) if (task.optBoolean("completed")) done++;
            count = String.valueOf(total - done);
        }
        if (snap == null) {
            count = "";
            done = 0;
            total = 0;
            empty = "افتح إيقاع اليوم للمزامنة";
        }

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_tasks);
        bindHeader(views, theme, title, count, done, total, narrow, stale);
        WidgetThemeBinder.text(views, R.id.widget_empty, empty, theme.muted);
        views.setOnClickPendingIntent(R.id.widget_title, WidgetThemeBinder.openApp(context, headerLink));
        views.setOnClickPendingIntent(R.id.widget_add, WidgetThemeBinder.openApp(context, "add_task"));
        views.setOnClickPendingIntent(R.id.widget_empty, WidgetThemeBinder.openApp(context, null));
        views.setRemoteAdapter(R.id.widget_list,
                WidgetListService.intentFor(context, WidgetListService.KIND_TASKS, widgetId));
        views.setEmptyView(R.id.widget_list, R.id.widget_empty);
        views.setPendingIntentTemplate(R.id.widget_list, WidgetThemeBinder.rowTemplate(context, widgetId));
        manager.updateAppWidget(widgetId, views);
    }

    private static void bindHeader(RemoteViews views, WidgetThemeBinder theme,
            String title, String count, int done, int total, boolean narrow, boolean stale) {
        theme.chrome(views);
        WidgetThemeBinder.text(views, R.id.widget_title, title, theme.text);
        views.setTextViewTextSize(R.id.widget_title, TypedValue.COMPLEX_UNIT_SP, narrow ? 15 : 17);
        WidgetThemeBinder.text(views, R.id.widget_count, stale ? "أمس" : count, stale ? theme.warnText : theme.text);
        WidgetThemeBinder.background(views, R.id.widget_count, stale ? theme.warnPill() : theme.pill());
        boolean showCount = stale || (!narrow && !count.isEmpty());
        views.setViewVisibility(R.id.widget_count, showCount ? View.VISIBLE : View.GONE);
        WidgetThemeBinder.background(views, R.id.widget_add, theme.primaryBtn());
        views.setImageViewResource(R.id.widget_add, theme.addIcon());
        theme.progress(views, R.id.widget_progress, done, total);
    }
}
