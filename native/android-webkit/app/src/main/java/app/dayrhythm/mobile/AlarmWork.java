package app.dayrhythm.mobile;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * The one thread for alarm changes the page asks for, in the order it asked. It belongs to the process, so a slow
 * update download cannot delay a dose and closing the app cannot drop one. Never shut it down.
 */
final class AlarmWork {
    private static final ExecutorService QUEUE =
            Executors.newSingleThreadExecutor(work -> new Thread(work, "DayRhythmAlarmWork"));

    private AlarmWork() {
    }

    static void run(Runnable work) {
        QUEUE.execute(() -> {
            try {
                work.run();
            } catch (RuntimeException failure) {
                android.util.Log.e("DayRhythmAlarm", "Alarm change failed", failure);
            }
        });
    }
}
