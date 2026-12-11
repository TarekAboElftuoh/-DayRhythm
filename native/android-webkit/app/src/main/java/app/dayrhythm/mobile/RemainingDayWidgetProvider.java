package app.dayrhythm.mobile;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONObject;

import java.time.Instant;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.Locale;

/** Home-screen Remaining Day widget: live schedule until sleep cutoff. */
public class RemainingDayWidgetProvider extends AppWidgetProvider {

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

    static void refresh(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, RemainingDayWidgetProvider.class));
        for (int id : ids) render(context, manager, id);
        if (ids.length > 0) manager.notifyAppWidgetViewDataChanged(ids, R.id.widget_list);
    }

    static void render(Context context, AppWidgetManager manager, int widgetId) {
        manager.updateAppWidget(widgetId, buildViews(context, widgetId, false));
    }

    static RemoteViews buildViews(Context context, int widgetId, boolean preview) {
        JSONObject snap = WidgetStore.snapshot(context);
        WidgetThemeBinder theme = new WidgetThemeBinder(WidgetStore.isSun(snap));
        String sleepLabel = formatSleepCutoff(snap);
        List<RemainingListFactory.Row> items = RemainingListFactory.select(snap, System.currentTimeMillis());
        int open = 0;
        for (RemainingListFactory.Row item : items) if (!item.done) open++;
        boolean showCount = snap != null && open > 0;
        String empty = snap == null ? "افتح إيقاع اليوم للمزامنة" : "انتهى جدول اليوم — تصبح على خير";
        boolean showPreviewItems = preview && !items.isEmpty();
        if (showPreviewItems) empty = previewSummary(items);

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_remaining);
        theme.chrome(views);
        WidgetThemeBinder.text(views, R.id.widget_title, "المتبقي من اليوم", theme.text);
        WidgetThemeBinder.text(views, R.id.widget_count, "\u2066" + open + "\u2069", theme.accent);
        WidgetThemeBinder.background(views, R.id.widget_count, theme.aquaPill());
        views.setViewVisibility(R.id.widget_count, showCount ? View.VISIBLE : View.GONE);
        WidgetThemeBinder.text(views, R.id.widget_sleep, sleepLabel, theme.muted);
        WidgetThemeBinder.background(views, R.id.widget_sleep, theme.pill());
        views.setTextViewCompoundDrawablesRelative(R.id.widget_sleep, theme.moon(), 0, 0, 0);
        views.setViewVisibility(R.id.widget_sleep, sleepLabel.isEmpty() ? View.GONE : View.VISIBLE);
        WidgetThemeBinder.text(views, R.id.widget_empty, empty, showPreviewItems ? theme.text : theme.muted);

        if (preview) {
            views.setViewVisibility(R.id.widget_list, View.GONE);
            views.setViewVisibility(R.id.widget_empty, View.VISIBLE);
            return views;
        }
        views.setOnClickPendingIntent(R.id.widget_header, WidgetThemeBinder.openApp(context, "open_schedule"));
        views.setOnClickPendingIntent(R.id.widget_empty, WidgetThemeBinder.openApp(context, "open_schedule"));
        views.setRemoteAdapter(R.id.widget_list,
                WidgetListService.intentFor(context, WidgetListService.KIND_REMAINING, widgetId));
        views.setEmptyView(R.id.widget_list, R.id.widget_empty);
        views.setPendingIntentTemplate(R.id.widget_list, WidgetThemeBinder.rowTemplate(context, widgetId));
        return views;
    }

    private static String formatSleepCutoff(JSONObject snap) {
        if (snap == null) return "";
        long sleepMs = snap.optLong("sleepEpochMs");
        if (sleepMs <= 0) return "";
        ZoneId zone;
        try {
            String tz = snap.optString("timeZone");
            zone = tz.isEmpty() ? ZoneId.systemDefault() : ZoneId.of(tz);
        } catch (Exception e) {
            zone = ZoneId.systemDefault();
        }
        ZonedDateTime zdt = Instant.ofEpochMilli(sleepMs).atZone(zone);
        int hour24 = zdt.getHour();
        int hour12 = hour24 % 12 == 0 ? 12 : hour24 % 12;
        String suffix = hour24 >= 12 ? "م" : "ص";
        String clock = String.format(Locale.US, "%d:%02d %s", hour12, zdt.getMinute(), suffix);
        return "حتى " + WidgetThemeBinder.time(clock);
    }

    private static String previewSummary(List<RemainingListFactory.Row> items) {
        StringBuilder sb = new StringBuilder();
        int limit = Math.min(2, items.size());
        for (int i = 0; i < limit; i++) {
            if (i > 0) sb.append('\n');
            sb.append(WidgetEmojiRenderer.title(false, items.get(i).emoji, items.get(i).title));
        }
        return sb.toString();
    }
}
