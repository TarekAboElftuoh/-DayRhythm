package app.dayrhythm.mobile;

import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_ALARM_ID;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_NOTIF_ID;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_KIND;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_TITLE;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_BODY;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_MED_ID;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_DOSE_TIME;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_SNOOZE_MIN;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_FUSION;

import android.app.KeyguardManager;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.PowerManager;

/** Screen state, wake lock and the lock-screen AlarmActivity card. */
final class AlarmScreen {
    private AlarmScreen() {
    }

    public static boolean shouldShowFullScreenAlert(Context context) {
        if (context == null) return true;
        try {
            PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
            boolean isInteractive = pm != null && pm.isInteractive();
            KeyguardManager km = (KeyguardManager) context.getSystemService(Context.KEYGUARD_SERVICE);
            boolean isLocked = km != null && km.isKeyguardLocked();
            return !isInteractive || isLocked;
        } catch (Exception ignored) {
            return true;
        }
    }

    private static PowerManager.WakeLock pending;
    private static int pendingId;
    static synchronized void handoff(int id) {
        if (pendingId != id || pending == null) return;
        if (pending.isHeld()) pending.release();
        pending = null;
    }

    static boolean direct(boolean fullScreenAllowed, boolean overlay, boolean foreground) {
        return !fullScreenAllowed && (overlay || foreground);
    }

    /** Android opens the card itself only with the permission and a visible, high-importance alarm channel. */
    static boolean systemOpensCard(boolean permission, int channelImportance) {
        return permission && channelImportance >= android.app.NotificationManager.IMPORTANCE_HIGH;
    }

    static boolean needsFallback(Context context) {
        android.app.NotificationManager nm = context.getSystemService(android.app.NotificationManager.class);
        boolean permission = Build.VERSION.SDK_INT < 34 || nm == null || nm.canUseFullScreenIntent();
        // IMPORTANCE_NONE also means notifications are off for the whole app.
        boolean system = systemOpensCard(permission, AlarmNotifier.channelImportance(context, false));
        boolean launch = direct(system, android.provider.Settings.canDrawOverlays(context), MainActivity.isInForeground);
        if (!system && !launch) VoiceExit.NO_ACTIVITY.log("lock");
        return launch;
    }

    static android.os.Bundle launchOptions() {
        if (Build.VERSION.SDK_INT < 34) return null;
        android.app.ActivityOptions options = android.app.ActivityOptions.makeBasic();
        if (Build.VERSION.SDK_INT >= 35) {
            options.setPendingIntentCreatorBackgroundActivityStartMode(
                    android.app.ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED);
        } else {
            options.setPendingIntentBackgroundActivityStartMode(
                    android.app.ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED);
        }
        return options.toBundle();
    }

    /** Brief bright wake lock so the card / alert is immediately visible. */
    private static PowerManager.WakeLock wakeScreen(Context context) {
        try {
            PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                PowerManager.WakeLock wakeLock = pm.newWakeLock(
                        PowerManager.SCREEN_BRIGHT_WAKE_LOCK
                                | PowerManager.ACQUIRE_CAUSES_WAKEUP
                                | PowerManager.ON_AFTER_RELEASE,
                        "DayRhythm:AlarmWakeLock"
                );
                wakeLock.setReferenceCounted(false);
                wakeLock.acquire(15_000L);
                return wakeLock;
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    public static void launchAlarmCard(
            Context context,
            int notifId,
            String alarmId,
            String kind,
            String title,
            String body,
            String medId,
            String doseTime,
            int snoozeMin
    ) {
        launchAlarmCard(context, notifId, alarmId, kind, title, body, medId, doseTime, snoozeMin, "");
    }

    public static void launchAlarmCard(
            Context context,
            int notifId,
            String alarmId,
            String kind,
            String title,
            String body,
            String medId,
            String doseTime,
            int snoozeMin,
            String fusionJson
    ) {
        if (context == null) return;
        synchronized (AlarmScreen.class) {
            handoff(pendingId);
            pendingId = notifId;
            pending = wakeScreen(context);
        }
        try {
            Intent fsIntent = new Intent(context, AlarmActivity.class);
            fsIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                    | Intent.FLAG_ACTIVITY_CLEAR_TOP
                    | Intent.FLAG_ACTIVITY_SINGLE_TOP
                    | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
            fsIntent.putExtra(EXTRA_NOTIF_ID, notifId);
            fsIntent.putExtra(EXTRA_ALARM_ID, alarmId != null ? alarmId : ("live_" + notifId));
            fsIntent.putExtra(EXTRA_KIND, kind != null ? kind : "general");
            fsIntent.putExtra(EXTRA_TITLE, title != null ? title : "تنبيه إيقاع اليوم");
            fsIntent.putExtra(EXTRA_BODY, body != null ? body : "");
            fsIntent.putExtra(EXTRA_MED_ID, medId != null ? medId : "");
            fsIntent.putExtra(EXTRA_DOSE_TIME, doseTime != null ? doseTime : "");
            fsIntent.putExtra(EXTRA_SNOOZE_MIN, ExactAlarmScheduler.sanitizeSnoozeMinutes(snoozeMin));
            fsIntent.putExtra(EXTRA_FUSION, fusionJson != null ? fusionJson : "");

            context.startActivity(fsIntent);
        } catch (Exception refused) {
            VoiceExit.NO_ACTIVITY.log("launch");
            handoff(notifId);
        }
    }

    /** Pushes an unlocked-screen alarm straight into the open WebView so the mobile Glass alert card appears immediately. */
    static void deliverToForegroundWebView(
            String alarmId, String kind, String title, String body, String medId,
            String doseTime, int snoozeMin, String fusionJson, boolean repeat
    ) {
        MainActivity activity = MainActivity.activeInstance;
        if (!MainActivity.isInForeground || activity == null || activity.isFinishing()) return;
        try {
            org.json.JSONObject detail = new org.json.JSONObject()
                    .put("alarmId", alarmId != null ? alarmId : "")
                    .put("kind", kind != null ? kind : "general")
                    .put("title", title != null ? title : "تنبيه إيقاع اليوم")
                    .put("body", body != null ? body : "")
                    .put("medicationId", medId != null ? medId : "")
                    .put("doseTime24", doseTime != null ? doseTime : "")
                    .put("repeat", repeat)
                    .put("snoozeMinutes", ExactAlarmScheduler.sanitizeSnoozeMinutes(snoozeMin));
            if (fusionJson != null && !fusionJson.isEmpty()) {
                org.json.JSONObject f = new org.json.JSONObject(fusionJson);
                for (String k : new String[]{"occurrenceKey", "sourceLabel", "soundFamily", "habitId", "dayTaskId", "taskId", "taskListId", "blockId"}) {
                    String v = f.optString(k, "");
                    if (!v.isEmpty()) detail.put(k, v);
                }
            }
            activity.evaluateJavascriptInWebView(
                    "window.dispatchEvent(new CustomEvent('dayrhythm:native-alert-fired', { detail: " + detail + " }));"
            );
        } catch (Exception ignored) {
        }
    }
}
