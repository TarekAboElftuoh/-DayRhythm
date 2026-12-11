package app.dayrhythm.mobile;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;

/**
 * Home-screen Gemini widget: spark (ask about today), a "type" pill and a mic. Each opens the
 * floating quick overlay on top of the home screen.
 */
public class GeminiWidgetProvider extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        for (int id : appWidgetIds) manager.updateAppWidget(id, buildViews(context));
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
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, GeminiWidgetProvider.class));
        if (ids.length > 0) manager.updateAppWidget(ids, buildViews(context));
    }

    private static RemoteViews buildViews(Context context) {
        WidgetThemeBinder theme = new WidgetThemeBinder(WidgetStore.isSun(WidgetStore.snapshot(context)));
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_gemini);
        WidgetThemeBinder.background(views, R.id.widget_root, theme.card());
        WidgetThemeBinder.background(views, R.id.widget_gemini_input, theme.pill());
        WidgetThemeBinder.background(views, R.id.widget_gemini_mic, theme.primaryBtn());
        views.setInt(R.id.widget_gemini_mic, "setColorFilter", theme.sun ? 0xFFFFFFFF : 0xFF000000);
        views.setInt(R.id.widget_gemini_spark, "setColorFilter", theme.accent);
        WidgetThemeBinder.text(views, R.id.widget_gemini_hint, "اكتب لـ ⁦Gemini⁩…", theme.muted);
        views.setOnClickPendingIntent(R.id.widget_gemini_input, overlay(context, "type", 7101));
        views.setOnClickPendingIntent(R.id.widget_gemini_mic, overlay(context, "voice", 7102));
        views.setOnClickPendingIntent(R.id.widget_gemini_spark, overlay(context, "today", 7103));
        return views;
    }

    private static PendingIntent overlay(Context context, String mode, int requestCode) {
        Intent intent = new Intent(context, QuickOverlayActivity.class)
                .putExtra(QuickOverlayActivity.EXTRA_MODE, mode)
                .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(context, requestCode, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
