package app.dayrhythm.mobile;

import java.util.function.BiConsumer;

/** One failed side effect must never suppress the other alarm actions. */
final class AlarmDelivery {
    private AlarmDelivery() {}

    interface Step { void run() throws Exception; }

    static void deliver(boolean silent, Step notify, Step arm, Step ring, BiConsumer<String, Exception> log) {
        attempt("notification", notify, log);
        if (silent) return;
        attempt("auto-snooze", arm, log);
        attempt("ring", ring, log);
    }

    static void attempt(String name, Step step, BiConsumer<String, Exception> log) {
        try { step.run(); }
        catch (Exception failure) { log.accept(name, failure); }
    }
}
