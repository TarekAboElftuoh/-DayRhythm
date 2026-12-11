package app.dayrhythm.mobile;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.widget.RemoteViews;

import org.json.JSONObject;

import java.util.List;

/** Home-screen Tasks widget: header, open count, add button and the task list. */
public class TasksWidgetProvider extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        for (int id : appWidgetIds) render(context, manager, id);
        manager.notifyAppWidgetViewDataChanged(appWidgetIds, R.id.widget_list);
        WidgetActionReceiver.scheduleBoundary(context);
    }

    @Override
    public void onDeleted(Context context, int[] appWidgetIds) {
        for (int id : appWidgetIds) WidgetStore.clearConfig(context, id);
    }

    static void refresh(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, TasksWidgetProvider.class));
        for (int id : ids) render(context, manager, id);
        manager.notifyAppWidgetViewDataChanged(ids, R.id.widget_list);
    }

    static void render(Context context, AppWidgetManager manager, int widgetId) {
        JSONObject snap = WidgetStore.snapshot(context);
        WidgetThemeBinder theme = new WidgetThemeBinder(WidgetStore.isSun(snap));
        String mode = WidgetStore.mode(context, widgetId);
        List<JSONObject> tasks = TasksListFactory.select(context, snap, widgetId);

        String title = "مهام اليوم";
        String count;
        String empty = "مفيش مهام النهارده";
        String headerLink = null;
        if (WidgetStore.MODE_SINGLE.equals(mode)) {
            JSONObject task = tasks.isEmpty() ? null : tasks.get(0);
            title = task == null ? "مهمة معيّنة" : task.optString("title");
            count = task == null || task.optInt("totalSubtasks") == 0 ? ""
                    : "⁦" + task.optInt("doneSubtasks") + "/" + task.optInt("totalSubtasks") + "⁩";
            empty = "المهمة مش موجودة";
            if (task != null) headerLink = "open_task:" + task.optString("id");
        } else {
            if (WidgetStore.MODE_HIGH.equals(mode)) {
                title = "الأولوية العالية";
                empty = "مفيش مهام عالية الأولوية";
            }
            int open = 0;
            for (JSONObject task : tasks) if (!task.optBoolean("completed")) open++;
            count = String.valueOf(open);
        }
        if (snap == null) {
            count = "";
            empty = "افتح إيقاع اليوم للمزامنة";
        }

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_tasks);
        WidgetThemeBinder.background(views, R.id.widget_root, theme.card());
        WidgetThemeBinder.text(views, R.id.widget_title, title, theme.text);
        WidgetThemeBinder.text(views, R.id.widget_count, count, theme.text);
        WidgetThemeBinder.background(views, R.id.widget_count, theme.pill());
        views.setViewVisibility(R.id.widget_count, count.isEmpty() ? android.view.View.GONE : android.view.View.VISIBLE);
        WidgetThemeBinder.text(views, R.id.widget_empty, empty, theme.muted);
        views.setImageViewResource(R.id.widget_add, theme.addIcon());
        views.setOnClickPendingIntent(R.id.widget_title, WidgetThemeBinder.openApp(context, headerLink));
        views.setOnClickPendingIntent(R.id.widget_add, WidgetThemeBinder.openApp(context, "add_task"));
        views.setOnClickPendingIntent(R.id.widget_empty, WidgetThemeBinder.openApp(context, null));
        views.setRemoteAdapter(R.id.widget_list,
                WidgetListService.intentFor(context, WidgetListService.KIND_TASKS, widgetId));
        views.setEmptyView(R.id.widget_list, R.id.widget_empty);
        views.setPendingIntentTemplate(R.id.widget_list, WidgetThemeBinder.rowTemplate(context, widgetId));
        manager.updateAppWidget(widgetId, views);
    }
}
