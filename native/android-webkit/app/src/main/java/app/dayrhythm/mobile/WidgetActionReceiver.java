package app.dayrhythm.mobile;

import android.app.ActivityOptions;
import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;

import org.json.JSONArray;
import org.json.JSONObject;

/** Widget row taps (toggle / open), the pin callback, and the "something on screen expired" alarm. */
public class WidgetActionReceiver extends BroadcastReceiver {
    static final String ACTION_WIDGET_ROW = "app.dayrhythm.mobile.ACTION_WIDGET_ROW";
    static final String ACTION_WIDGET_PINNED = "app.dayrhythm.mobile.ACTION_WIDGET_PINNED";
    static final String ACTION_WIDGET_BOUNDARY = "app.dayrhythm.mobile.ACTION_WIDGET_BOUNDARY";
    static final String EXTRA_OP = "op";
    static final String EXTRA_TASK_ID = "task_id";
    static final String EXTRA_SUBTASK_ID = "subtask_id";
    static final String EXTRA_HABIT_ID = "habit_id";

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent == null ? null : intent.getAction();
        if (ACTION_WIDGET_ROW.equals(action)) {
            onRow(context, intent);
        } else if (ACTION_WIDGET_PINNED.equals(action)) {
            int id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
            String taskId = intent.getStringExtra(EXTRA_TASK_ID);
            if (id != AppWidgetManager.INVALID_APPWIDGET_ID && taskId != null && !taskId.isEmpty()) {
                WidgetStore.saveConfig(context, id, WidgetStore.MODE_SINGLE, taskId);
            }
            refreshWidgets(context);
        } else if (ACTION_WIDGET_BOUNDARY.equals(action)) {
            refreshWidgets(context);
        }
    }

    private void onRow(Context context, Intent intent) {
        String op = intent.getStringExtra(EXTRA_OP);
        String taskId = intent.getStringExtra(EXTRA_TASK_ID);
        if (op == null) return;
        if ("open".equals(op)) {
            open(context, taskId != null ? "open_task:" + taskId : "open_habits");
            return;
        }
        if (!op.startsWith("toggle_")) return;
        boolean changed = WidgetStore.toggle(context, op, taskId,
                intent.getStringExtra(EXTRA_SUBTASK_ID), intent.getStringExtra(EXTRA_HABIT_ID));
        if (!changed) return;
        refreshWidgets(context);
        tick(context);
        MainActivity activity = MainActivity.activeInstance;
        if (activity != null) {
            activity.evaluateJavascriptInWebView("window.dispatchEvent(new Event('dayrhythm:widget-actions'))");
        }
    }

    private static void open(Context context, String deepLink) {
        try {
            ActivityOptions options = ActivityOptions.makeBasic();
            if (Build.VERSION.SDK_INT >= 34) {
                options.setPendingIntentBackgroundActivityStartMode(
                        ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED);
            }
            WidgetThemeBinder.openApp(context, deepLink)
                    .send(context, 0, null, null, null, null, options.toBundle());
        } catch (Exception ignored) {
        }
    }

    private static void tick(Context context) {
        Vibrator vibrator = (Vibrator) context.getSystemService(Context.VIBRATOR_SERVICE);
        if (vibrator == null || !vibrator.hasVibrator()) return;
        VibrationEffect effect = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                ? VibrationEffect.createPredefined(VibrationEffect.EFFECT_TICK)
                : VibrationEffect.createOneShot(12, VibrationEffect.DEFAULT_AMPLITUDE);
        vibrator.vibrate(effect, new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION_EVENT).build());
    }

    /** Redraws every placed widget and re-arms the next boundary alarm. */
    static void refreshWidgets(Context context) {
        Context app = context.getApplicationContext();
        TasksWidgetProvider.refresh(app);
        NowPrayersWidgetProvider.refresh(app);
        scheduleBoundary(app);
    }

    private static boolean anyPlaced(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        return manager.getAppWidgetIds(new ComponentName(context, TasksWidgetProvider.class)).length > 0
                || manager.getAppWidgetIds(new ComponentName(context, NowPrayersWidgetProvider.class)).length > 0;
    }

    /** Inexact alarm at the next instant a drawn widget goes out of date (the app may be closed). */
    static void scheduleBoundary(Context context) {
        JSONObject snap = WidgetStore.snapshot(context);
        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (snap == null || alarms == null || !anyPlaced(context)) return;
        long now = System.currentTimeMillis();
        long next = now + WidgetStore.DAY_MS;
        for (String key : new String[]{"sunriseEpochMs", "maghribEpochMs"}) {
            next = Math.min(next, WidgetStore.nextDaily(snap.optLong(key), now));
        }
        JSONArray prayers = snap.optJSONArray("prayers");
        for (int i = 0; prayers != null && i < prayers.length(); i++) {
            JSONObject p = prayers.optJSONObject(i);
            if (p != null) next = Math.min(next, WidgetStore.nextDaily(p.optLong("epochMs"), now));
        }
        JSONArray timeline = snap.optJSONArray("timeline");
        for (int i = 0; timeline != null && i < timeline.length(); i++) {
            JSONObject item = timeline.optJSONObject(i);
            if (item == null) continue;
            for (String key : new String[]{"startEpochMs", "endEpochMs"}) {
                if (item.optLong(key) > now) next = Math.min(next, item.optLong(key));
            }
        }
        JSONObject card = snap.optJSONObject("nowCard");
        if (card != null && card.optLong("targetEpochMs") > now) next = Math.min(next, card.optLong("targetEpochMs"));
        Intent intent = new Intent(context, WidgetActionReceiver.class).setAction(ACTION_WIDGET_BOUNDARY);
        PendingIntent pending = PendingIntent.getBroadcast(context, 0, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        alarms.set(AlarmManager.RTC, next + 1000, pending);
    }
}
