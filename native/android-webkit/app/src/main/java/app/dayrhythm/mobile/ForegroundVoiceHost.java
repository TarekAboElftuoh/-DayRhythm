package app.dayrhythm.mobile;

import android.app.KeyguardManager;
import android.content.Context;
import android.content.Intent;
import android.os.Handler;
import android.os.Looper;
import android.widget.Toast;

import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Consumer;

import static app.dayrhythm.mobile.ReminderAlarmReceiver.*;

/**
 * Voice while MainActivity is in front. Android gives the microphone to a visible screen only, so with another
 * app open the newest alert waits here until the user taps it. AlarmActivity runs its own session on the lock screen.
 */
final class ForegroundVoiceHost {
    record Alert(int id, long fired, Intent intent) {}

    /** The Android half, so the lifecycle can run in plain JVM tests. Every call is on the main thread. */
    interface Screen {
        boolean live(Alert alert);
        boolean locked();
        AlarmVoiceSession start(Alert alert, Consumer<String> status);
        void later(Runnable retry);
        void show(String line);
        void log(VoiceExit why);
    }

    private final Screen screen;
    private Alert alert;
    private AlarmVoiceSession session;
    private boolean resumed;
    private int generation;

    ForegroundVoiceHost(Screen screen) {
        this.screen = screen;
    }

    /** A newer alert always ends the older session, even when the new one may not use voice. */
    void onAlert(Alert next, boolean lockScreenCard) {
        end();
        alert = next;
        if (lockScreenCard) return;
        if (resumed) begin();
        else screen.log(VoiceExit.NO_ACTIVITY);
    }

    void onResume() {
        resumed = true;
        begin();
    }

    void onPause() {
        resumed = false;
        end();
    }

    void onHandled() {
        end();
        alert = null;
    }

    private void end() {
        generation++;
        if (session != null) session.stop();
        session = null;
    }

    private void begin() {
        end();
        if (!resumed || alert == null) return;
        if (!screen.live(alert)) { // answered, or older than its minute: nothing to explain
            alert = null;
            return;
        }
        int token = generation;
        if (screen.locked()) { // AlarmActivity owns the locked phone
            screen.later(() -> { if (token == generation) begin(); });
            return;
        }
        session = screen.start(alert, line -> { if (token == generation) screen.show(line); });
        if (session == null) alert = null; // refused by a rule, so a second resume would only repeat it
    }

    // ── Android wiring ──────────────────────────────────────────────────────────────

    private static ForegroundVoiceHost host; // main thread only

    private static void onMain(Context context, Consumer<ForegroundVoiceHost> step) {
        Context app = context.getApplicationContext();
        Runnable run = () -> {
            if (host == null) host = new ForegroundVoiceHost(new Phone(app));
            step.accept(host);
        };
        if (Looper.myLooper() == Looper.getMainLooper()) run.run();
        else new Handler(Looper.getMainLooper()).post(run);
    }

    static Intent putAlert(Intent target, int notifId, String alarmId, String kind, String title, String body,
            String medId, String doseTime, int snoozeMin, String fusion) {
        return target.putExtra(EXTRA_NOTIF_ID, notifId).putExtra(EXTRA_ALARM_ID, alarmId).putExtra(EXTRA_KIND, kind)
                .putExtra(EXTRA_TITLE, title).putExtra(EXTRA_BODY, body).putExtra(EXTRA_MED_ID, medId)
                .putExtra(EXTRA_DOSE_TIME, doseTime).putExtra(EXTRA_SNOOZE_MIN, snoozeMin).putExtra(EXTRA_FUSION, fusion);
    }

    /** Call after ActiveAlertStore.put, which stamps the fire time. Safe on any thread. */
    static void offer(Context context, Intent snapshot, boolean lockScreenCard, boolean silent) {
        try {
            int id = snapshot.getIntExtra(EXTRA_NOTIF_ID, -1);
            if (silent) { // never rang, so voice is not offered and an alert already on screen keeps its session
                VoiceExit why = VoiceAlertGate.check(context, snapshot, null).exit();
                (why == null ? VoiceExit.MUTED : why).log("silent");
                if (why == VoiceExit.SLIDER_SILENT) onMain(context, h -> { if (h.resumed) h.screen.show(why.line()); });
                return;
            }
            Alert next = new Alert(id, ActiveAlertStore.firedAtMs(context, id), snapshot);
            onMain(context, h -> h.onAlert(next, lockScreenCard));
        } catch (RuntimeException broken) {
            VoiceExit.ERROR.log("offer");
        }
    }

    static void resumed(Context context) { onMain(context, ForegroundVoiceHost::onResume); }
    static void paused(Context context) { onMain(context, ForegroundVoiceHost::onPause); }
    /** The lock-screen card was answered. The app may resume before that broadcast closes the alert. */
    static void handled(Context context) { onMain(context, ForegroundVoiceHost::onHandled); }

    private static final class Phone implements Screen {
        private final Context app;
        private Toast toast;

        Phone(Context app) {
            this.app = app;
        }

        @Override public boolean live(Alert a) {
            return ActiveAlertStore.firedAtMs(app, a.id()) == a.fired()
                    && VoiceAlertGate.remainingMs(a.fired(), System.currentTimeMillis()) > 0;
        }

        @Override public boolean locked() {
            KeyguardManager keyguard = app.getSystemService(KeyguardManager.class);
            return keyguard != null && keyguard.isKeyguardLocked();
        }

        @Override public AlarmVoiceSession start(Alert a, Consumer<String> status) {
            if (VoiceEnrollment.running) return AlarmVoiceHub.refuse(VoiceExit.ENROLLING, status);
            return AlarmVoiceHub.start(app, a.intent(), new AtomicBoolean(), status);
        }

        @Override public void later(Runnable retry) {
            new Handler(Looper.getMainLooper()).postDelayed(retry, 300);
        }

        /** The web card has no voice line, so the app shows a short toast instead. */
        @Override public void show(String line) {
            if (toast != null) toast.cancel();
            toast = line.isEmpty() ? null : Toast.makeText(app, line, Toast.LENGTH_SHORT);
            if (toast != null) toast.show();
        }

        @Override public void log(VoiceExit why) {
            why.log("app");
        }
    }
}
