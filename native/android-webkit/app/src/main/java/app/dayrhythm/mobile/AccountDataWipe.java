package app.dayrhythm.mobile;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Log;

/**
 * Removes what the leaving account stored natively, on sign-out and on a direct switch. Runs on the caller's
 * thread, so the page cannot read the old queues afterwards or have its next push erased.
 *
 * Left alone on purpose: the scheduled alarm batch (the page's next batch replaces it and cancels stale alarms),
 * the 48 h list of taken dose ids (it stops a second alert for a dose already taken) and device preferences.
 */
final class AccountDataWipe {
    private AccountDataWipe() {
    }

    static void run(Context context) {
        Context app = context.getApplicationContext();
        step("sqlite", () -> LocalSqliteStore.getInstance(app).queueWipe());
        // Undrained taps would otherwise be applied to the next account.
        step("quick actions", () -> {
            synchronized (QuickActionProcessor.class) {
                app.getSharedPreferences(ReminderAlarmReceiver.PREFS_ALARMS, Context.MODE_PRIVATE).edit()
                        .remove(QuickActionProcessor.KEY_PENDING_ACTIONS).apply();
            }
            HealthActions.prefs(app).edit().clear().apply();
        });
        step("widgets", () -> {
            synchronized (WidgetStore.class) {
                SharedPreferences prefs = WidgetStore.prefs(app);
                SharedPreferences.Editor edit = prefs.edit();
                for (String key : prefs.getAll().keySet()) {
                    if (!key.startsWith("mode_") && !key.startsWith("task_")) edit.remove(key);
                }
                edit.apply();
            }
            WidgetBoundaryScheduler.refreshAndRearm(app);
        });
        // Left in place, these would keep renewing the old account's doses for ever.
        step("medication rules", () -> {
            synchronized (ExactAlarmScheduler.class) { NativeMedRuleStore.clear(app); }
        });
        step("alerts", () -> ActiveAlertCloser.cancelAllActiveAlarms(app));
        // Snoozes keep their titles and return after a reboot. A snoozed prayer belongs to no account.
        step("snoozes", () -> SnoozeStore.cancelStaleSlots(app, id -> !id.startsWith("prayer_")));
        step("voiceprint", () -> {
            if (!LegacyVoiceprintCleanup.purge(app)) throw new IllegalStateException("incomplete");
        });
    }

    /** One failure must not keep the rest of the account's data on the phone. */
    private static void step(String name, Runnable work) {
        try {
            work.run();
        } catch (RuntimeException failure) {
            Log.e("AccountDataWipe", "Could not clear " + name, failure);
        }
    }
}
