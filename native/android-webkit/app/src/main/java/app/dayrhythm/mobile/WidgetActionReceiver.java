package app.dayrhythm.mobile;

import android.app.ActivityOptions;
import android.appwidget.AppWidgetManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;

/** Widget row taps (toggle / open), the pin callback, and the boundary refresh alarm. */
public class WidgetActionReceiver extends BroadcastReceiver {
    static final String ACTION_WIDGET_ROW = "app.dayrhythm.mobile.ACTION_WIDGET_ROW";
    static final String ACTION_WIDGET_PINNED = "app.dayrhythm.mobile.ACTION_WIDGET_PINNED";
    static final String ACTION_WIDGET_BOUNDARY = "app.dayrhythm.mobile.ACTION_WIDGET_BOUNDARY";
    static final String ACTION_WIDGET_HEALTH = "app.dayrhythm.mobile.ACTION_WIDGET_HEALTH";
    static final String EXTRA_OP = "op";
    static final String EXTRA_TASK_ID = "task_id";
    static final String EXTRA_SUBTASK_ID = "subtask_id";
    static final String EXTRA_HABIT_ID = "habit_id";
    static final String EXTRA_DEEP_LINK = "deep_link";

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent == null ? null : intent.getAction();
        if (ACTION_WIDGET_ROW.equals(action)) {
            onRow(context, intent);
        } else if (ACTION_WIDGET_HEALTH.equals(action)) {
            if ("undo".equals(intent.getStringExtra(EXTRA_OP))) {
                HealthActions.undo(context, intent.getStringExtra(HealthActions.EXTRA_KEY));
            }
            else HealthActions.addWater(context);
            tick(context);
        } else if (ACTION_WIDGET_PINNED.equals(action)) {
            int id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID,
                    AppWidgetManager.INVALID_APPWIDGET_ID);
            String taskId = intent.getStringExtra(EXTRA_TASK_ID);
            if (id != AppWidgetManager.INVALID_APPWIDGET_ID && taskId != null && !taskId.isEmpty()) {
                WidgetStore.saveConfig(context, id, WidgetStore.MODE_SINGLE, taskId);
            }
            WidgetBoundaryScheduler.refreshAndRearm(context);
        } else if (ACTION_WIDGET_BOUNDARY.equals(action)) {
            WidgetBoundaryScheduler.refreshAndRearm(context);
        }
    }

    private void onRow(Context context, Intent intent) {
        String op = intent.getStringExtra(EXTRA_OP);
        String taskId = intent.getStringExtra(EXTRA_TASK_ID);
        if (op == null) return;
        if ("open".equals(op)) {
            String deepLink = intent.getStringExtra(EXTRA_DEEP_LINK);
            if (deepLink == null || deepLink.isEmpty()) {
                deepLink = taskId != null && !taskId.isEmpty() ? "open_task:" + taskId : "open_habits";
            }
            open(context, deepLink);
            return;
        }
        if (!op.startsWith("toggle_")) return;
        String subtaskId = intent.getStringExtra(EXTRA_SUBTASK_ID);
        String habitId = intent.getStringExtra(EXTRA_HABIT_ID);
        int result = WidgetStore.toggle(context, op, taskId, subtaskId, habitId);
        if (result < 0) return;
        if (result == 1) {
            WidgetStore.hold(context, WidgetHolds.key(op, taskId, subtaskId, habitId),
                    System.currentTimeMillis() + WidgetHolds.HOLD_MS);
        }
        WidgetBoundaryScheduler.refreshAndRearm(context);
        tick(context);
        MainActivity activity = MainActivity.activeInstance;
        if (activity != null) {
            activity.evaluateJavascriptInWebView("window.dispatchEvent(new Event('dayrhythm:widget-actions'))");
        }
        if (result == 1) settleLater(context);
    }

    /** Stage 2: once the hold expires, redraw so the completed row settles to the bottom. */
    private void settleLater(Context context) {
        Context app = context.getApplicationContext();
        PendingResult pending = goAsync();
        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            try {
                WidgetBoundaryScheduler.refreshAll(app);
            } finally {
                pending.finish();
            }
        }, WidgetHolds.HOLD_MS);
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
        WidgetBoundaryScheduler.refreshAndRearm(context);
    }
}
