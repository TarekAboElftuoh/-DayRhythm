package app.dayrhythm.mobile;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.widget.RemoteViews;

/** In-app launcher pinning for all five home-screen widgets with live Dark/Sun preview. */
final class WidgetPinHelper {
    private WidgetPinHelper() {
    }

    static boolean requestPin(Context context, String kind, String taskId) {
        if (context == null || kind == null) return false;
        Context app = context.getApplicationContext();
        AppWidgetManager manager = AppWidgetManager.getInstance(app);
        if (manager == null || !manager.isRequestPinAppWidgetSupported()) return false;

        String cleanTaskId = sanitizeId(taskId);
        ComponentName provider;
        RemoteViews preview;
        switch (kind) {
            case "tasks":
                provider = new ComponentName(app, TasksWidgetProvider.class);
                preview = TasksWidgetProvider.buildPreview(app, cleanTaskId);
                break;
            case "habits":
                provider = new ComponentName(app, HabitsWidgetProvider.class);
                preview = HabitsWidgetProvider.buildViews(app, AppWidgetManager.INVALID_APPWIDGET_ID, true);
                break;
            case "remaining":
            case "timeline":
                provider = new ComponentName(app, RemainingDayWidgetProvider.class);
                preview = RemainingDayWidgetProvider.buildViews(app, AppWidgetManager.INVALID_APPWIDGET_ID, true);
                break;
            case "now_prayers":
                provider = new ComponentName(app, NowPrayersWidgetProvider.class);
                preview = NowPrayersWidgetProvider.buildViews(app, false);
                break;
            case "gemini":
                provider = new ComponentName(app, GeminiWidgetProvider.class);
                preview = GeminiWidgetProvider.buildViews(app, false);
                break;
            default:
                return false;
        }

        Bundle extras = new Bundle();
        if (preview != null) {
            extras.putParcelable(AppWidgetManager.EXTRA_APPWIDGET_PREVIEW, preview);
        }

        Intent cb = new Intent(app, WidgetActionReceiver.class)
                .setAction(WidgetActionReceiver.ACTION_WIDGET_PINNED);
        if ("tasks".equals(kind) && cleanTaskId != null) {
            cb.putExtra(WidgetActionReceiver.EXTRA_TASK_ID, cleanTaskId);
        }
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            flags |= PendingIntent.FLAG_MUTABLE;
        }
        int reqCode = ("pin:" + kind + ":" + (cleanTaskId == null ? "" : cleanTaskId)).hashCode();
        PendingIntent callback = PendingIntent.getBroadcast(app, reqCode, cb, flags);
        try {
            return manager.requestPinAppWidget(provider, extras, callback);
        } catch (Exception ignored) {
            return false;
        }
    }

    private static String sanitizeId(String value) {
        if (value == null) return null;
        String trimmed = value.trim();
        if (trimmed.isEmpty() || "undefined".equals(trimmed) || "null".equals(trimmed)) return null;
        return trimmed;
    }
}
