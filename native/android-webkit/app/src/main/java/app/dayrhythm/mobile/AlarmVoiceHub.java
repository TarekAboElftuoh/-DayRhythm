package app.dayrhythm.mobile;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.AudioManager;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;

import java.util.Arrays;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Consumer;

import static app.dayrhythm.mobile.ReminderAlarmReceiver.*;

/** One microphone across alarm hosts. Section 5 must pass before real actions are enabled. */
final class AlarmVoiceHub {
    /** The web card says «وضع تجريبي» until VoiceAlarmBridge.emit sends testMode:false. Change both together. */
    static final boolean TEST_MODE = true;
    private static final AtomicReference<AlarmVoiceSession> live = new AtomicReference<>();
    private static volatile Fire muted;
    private record Fire(int id, long at) {}

    static void stop(int id) {
        AlarmVoiceSession session = live.get();
        if (session != null && (id == -1 || id == session.id)) session.stop();
    }

    static void mute(int id, long fired) {
        muted = new Fire(id, fired);
        stop(id);
    }

    static void replace(AlarmVoiceSession next) {
        AlarmVoiceSession old = live.getAndSet(next);
        if (old != null) old.stop();
    }

    static boolean available(Context app) {
        try {
            AudioManager audio = app.getSystemService(AudioManager.class);
            return app.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
                    && audio != null && audio.getMode() == AudioManager.MODE_NORMAL;
        } catch (RuntimeException unavailable) {
            return false;
        }
    }

    static AlarmVoiceSession start(Context context, Intent intent, AtomicBoolean action, Consumer<String> status) {
        if (intent == null || action.get()) return null;
        Context app = context.getApplicationContext();
        Intent snapshot = new Intent(intent);
        int id = snapshot.getIntExtra(EXTRA_NOTIF_ID, -1);
        long fired = VoiceAlertGate.eligibleFireTime(app, snapshot, null);
        Fire fire = new Fire(id, fired);
        if (fired == 0 || fire.equals(muted)) return null;
        Handler main = new Handler(Looper.getMainLooper());
        AtomicBoolean focus = new AtomicBoolean();
        String uid = CloudSignalClient.getSavedUid(app);
        if (uid == null || uid.trim().isEmpty()) return null;
        AlarmVoiceSession session = new AlarmVoiceSession(id, fired, action, System::currentTimeMillis,
                command -> !fire.equals(muted) && available(app) && uid.equals(CloudSignalClient.getSavedUid(app))
                        && VoiceAlertGate.eligibleFireTime(app, snapshot, command) == fired,
                line -> main.post(() -> status.accept(line)), () -> {
                    try {
                        if (focus.getAndSet(false)) AlarmVoiceAudio.endSession(id);
                    } catch (RuntimeException | LinkageError ignored) {}
                });
        replace(session);
        // Deadline and call checks must keep running even during a slow score.
        Runnable guard = new Runnable() {
            public void run() {
                if (!session.active() || !available(app)) {
                    session.stop();
                    return;
                }
                main.postDelayed(this, Math.min(150, VoiceAlertGate.remainingMs(fired, System.currentTimeMillis())));
            }
        };
        new Thread(() -> {
            byte[] print = null;
            try {
                if (!session.active() || !available(app)
                        || AlarmVoiceEngines.modelState(app) != AlarmVoiceEngines.ModelState.READY) return;
                VoiceprintStore store = new VoiceprintStore(app);
                if (store.status(null) == VoiceprintStore.Status.EMPTY) return;
                try (AlarmVoiceEngine engine = AlarmVoiceEngines.openOrNull(app)) {
                    if (engine == null || !session.active()) return;
                    print = store.load(engine.modelId());
                    if (print == null || !session.active()) return;
                    AlarmVoiceAudio.beginSession(id);
                    focus.set(true);
                    if (!session.active()) {
                        if (focus.getAndSet(false)) AlarmVoiceAudio.endSession(id);
                        return;
                    }
                    main.post(guard);
                    try {
                        if (!session.open(AlarmVoiceEngines.newMic())) return;
                        AlarmVoiceEngine.Command command = session.listen(engine, print,
                                low -> {
                                    if (low) AlarmVoiceAudio.duck(id,
                                            SystemClock.elapsedRealtime() + AlarmVoiceAudio.MAX_DUCK_MS);
                                    else AlarmVoiceAudio.restore(id);
                                });
                        if (command == null || !session.active()) return;
                        synchronized (ExactAlarmScheduler.class) {
                            session.commit(command, TEST_MODE, accepted -> dispatch(app, snapshot, fired, accepted));
                        }
                    } finally {
                        session.stop();
                    }
                }
            } catch (Exception | LinkageError ignored) {
                // No engine or capture failure leaves the manual alarm running.
            } finally {
                session.stop();
                main.removeCallbacks(guard);
                live.compareAndSet(session, null);
                if (print != null) Arrays.fill(print, (byte) 0);
            }
        }, "AlarmVoice").start();
        return session;
    }

    record Request(String action, String waterOpId, Integer snoozeMinutes) {}

    static Request request(AlarmVoiceEngine.Command command, long now, int snooze) {
        return switch (command) {
            case DONE -> new Request(ACTION_MARK_DONE, "w_nat_" + Long.toString(now, 36), null);
            case SNOOZE -> new Request(ACTION_SNOOZE, null, snooze);
            case DISMISS -> new Request(ACTION_DISMISS, null, null);
        };
    }

    private static void dispatch(Context app, Intent snapshot, long fired, AlarmVoiceEngine.Command command) {
        Request data = request(command, System.currentTimeMillis(), snapshot.getIntExtra(EXTRA_SNOOZE_MIN, 5));
        Intent request = new Intent(snapshot).setAction(data.action());
        if (data.waterOpId() != null) request.putExtra(EXTRA_WATER_OP_ID, data.waterOpId());
        if (data.snoozeMinutes() != null) request.putExtra(EXTRA_SNOOZE_MIN, data.snoozeMinutes().intValue());
        dispatchVoice(app, request, fired, false);
    }
}
