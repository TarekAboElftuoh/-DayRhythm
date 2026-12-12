package app.dayrhythm.mobile;

import android.app.PendingIntent;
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

/** Home-screen Daily Habits widget: done/total Aqua pill, progress bar and 1-tap checklist. */
public class HabitsWidgetProvider extends AppWidgetProvider {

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
        WidgetBoundaryScheduler.refreshAndRearm(context);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        render(context, manager, id);
    }

    static void refresh(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, HabitsWidgetProvider.class));
        for (int id : ids) render(context, manager, id);
        if (ids.length > 0) manager.notifyAppWidgetViewDataChanged(ids, R.id.widget_list);
    }

    static void render(Context context, AppWidgetManager manager, int widgetId) {
        manager.updateAppWidget(widgetId, buildViews(context, widgetId, false));
    }

    static RemoteViews buildViews(Context context, int widgetId, boolean preview) {
        JSONObject snap = WidgetStore.snapshot(context);
        WidgetThemeBinder theme = new WidgetThemeBinder(WidgetStore.isSun(snap));
        boolean narrow = !preview && WidgetThemeBinder.narrowerThan(AppWidgetManager.getInstance(context), widgetId, 210);
        boolean stale = snap != null && WidgetStore.isStaleDay(snap);
        List<JSONObject> habits = HabitsListFactory.select(context, snap);
        int total = 0;
        int done = 0;
        for (JSONObject habit : habits) {
            if (!HabitsListFactory.status(habit).isEmpty()) continue;
            total++;
            if (HabitsListFactory.done(habit) && (!stale || HabitsListFactory.held(context, habit.optString("id")))) {
                done++;
            }
        }

        String count = snap != null && total > 0 ? "\u2066" + done + "/" + total + "\u2069" : "";
        if (stale) count = "أمس";
        String empty = snap == null ? "افتح إيقاع اليوم للمزامنة" : "مفيش عادات النهارده";
        if (preview && !habits.isEmpty()) {
            empty = previewSummary(habits);
        }

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_habits);
        theme.chrome(views);
        WidgetThemeBinder.text(views, R.id.widget_title, narrow ? "العادات" : "العادات اليومية", theme.text);
        views.setTextViewTextSize(R.id.widget_title, TypedValue.COMPLEX_UNIT_SP, narrow ? 15 : 15.5f);
        WidgetThemeBinder.text(views, R.id.widget_count, count, stale ? theme.warnText : theme.accent);
        WidgetThemeBinder.background(views, R.id.widget_count, stale ? theme.warnPill() : theme.aquaPill());
        views.setViewVisibility(R.id.widget_count, count.isEmpty() ? View.GONE : View.VISIBLE);
        theme.progress(views, R.id.widget_progress, done, total);
        views.setViewVisibility(R.id.widget_progress, total > 0 ? View.VISIBLE : View.GONE);
        WidgetThemeBinder.text(views, R.id.widget_empty, empty, preview && !habits.isEmpty() ? theme.text : theme.muted);

        if (preview) {
            views.setViewVisibility(R.id.widget_list, View.GONE);
            views.setViewVisibility(R.id.widget_empty, View.VISIBLE);
            return views;
        }
        PendingIntent openHabits = WidgetThemeBinder.openApp(context, "open_habits");
        views.setOnClickPendingIntent(R.id.widget_root, openHabits);
        views.setOnClickPendingIntent(R.id.widget_header, openHabits);
        views.setOnClickPendingIntent(R.id.widget_empty, openHabits);
        views.setRemoteAdapter(R.id.widget_list,
                WidgetListService.intentFor(context, WidgetListService.KIND_HABITS, widgetId));
        views.setEmptyView(R.id.widget_list, R.id.widget_empty);
        views.setPendingIntentTemplate(R.id.widget_list, WidgetThemeBinder.rowTemplate(context, widgetId));
        return views;
    }

    private static String previewSummary(List<JSONObject> habits) {
        StringBuilder sb = new StringBuilder();
        int limit = Math.min(2, habits.size());
        for (int i = 0; i < limit; i++) {
            JSONObject h = habits.get(i);
            if (i > 0) sb.append('\n');
            String emoji = h.optString("emoji");
            sb.append(emoji.isEmpty() ? "" : emoji + " ").append(h.optString("title"));
            String label = HabitsListFactory.status(h);
            if (!label.isEmpty()) sb.append(" · ").append(label);
        }
        return sb.toString();
    }
}
