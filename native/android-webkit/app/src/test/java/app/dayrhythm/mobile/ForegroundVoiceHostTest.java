package app.dayrhythm.mobile;

import org.junit.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Consumer;

import app.dayrhythm.mobile.ForegroundVoiceHost.Alert;
import static org.junit.Assert.*;

public class ForegroundVoiceHostTest {
    private final List<AlarmVoiceSession> sessions = new ArrayList<>();
    private final List<Integer> started = new ArrayList<>();
    private final List<String> shown = new ArrayList<>();
    private final List<VoiceExit> logged = new ArrayList<>();
    private final List<Runnable> later = new ArrayList<>();
    private boolean live = true, locked, refuse;
    private Consumer<String> status;
    private final Alert water = new Alert(1, 1000, null), task = new Alert(2, 2000, null);

    private final ForegroundVoiceHost host = new ForegroundVoiceHost(new ForegroundVoiceHost.Screen() {
        public boolean live(Alert alert) { return live; }
        public boolean locked() { return locked; }
        public AlarmVoiceSession start(Alert alert, Consumer<String> line) {
            started.add(alert.id());
            status = line;
            if (refuse) {
                line.accept(VoiceExit.MEDICINE.line());
                return null;
            }
            AlarmVoiceSession session = new AlarmVoiceSession(alert.id(), alert.fired(), new AtomicBoolean(),
                    alert::fired, command -> null, text -> {}, () -> {});
            sessions.add(session);
            return session;
        }
        public void later(Runnable retry) { later.add(retry); }
        public void show(String line) { shown.add(line); }
        public void log(VoiceExit why) { logged.add(why); }
    });

    private int open() {
        int count = 0;
        for (AlarmVoiceSession s : sessions) if (s.active()) count++;
        return count;
    }

    @Test public void openAppStartsAtOnce() {
        host.onResume();
        assertTrue(started.isEmpty());
        host.onAlert(water, false);
        assertEquals(List.of(1), started);
        assertEquals(1, open());
    }

    @Test public void anotherAppInFrontWaitsForTheTap() {
        host.onAlert(water, false);
        assertTrue(started.isEmpty());
        assertEquals(List.of(VoiceExit.NO_ACTIVITY), logged);
        host.onResume();
        assertEquals(List.of(1), started);
    }

    @Test public void leavingStopsAndReturningStartsOneSession() {
        host.onResume();
        host.onAlert(water, false);
        host.onPause();
        assertEquals(0, open());
        host.onResume();
        host.onResume();
        assertEquals(1, open());
    }

    @Test public void answeredOrOldAlertStaysQuiet() {
        host.onAlert(water, false);
        live = false;
        host.onResume();
        live = true;
        host.onPause();
        host.onResume();
        assertTrue(started.isEmpty());
        assertTrue(shown.isEmpty());
    }

    @Test public void newerMedicineEndsTheOlderSession() {
        host.onResume();
        host.onAlert(water, false);
        refuse = true;
        host.onAlert(task, false);
        assertEquals(0, open());
        assertEquals(List.of(VoiceExit.MEDICINE.line()), shown);
        host.onPause();
        host.onResume();
        assertEquals("the refusal is shown once", 2, started.size());
    }

    @Test public void lockScreenCardOwnsLockedAlerts() {
        host.onAlert(water, true);
        assertTrue(started.isEmpty());
        assertTrue(logged.isEmpty());
        locked = true;
        host.onResume();
        assertTrue(started.isEmpty());
        locked = false;
        later.remove(0).run();
        assertEquals(List.of(1), started);
    }

    @Test public void unlockCheckStopsWhenTheAppLeaves() {
        host.onAlert(water, true);
        locked = true;
        host.onResume();
        host.onPause();
        locked = false;
        later.remove(0).run();
        assertTrue(started.isEmpty());
    }

    @Test public void answeredCardDoesNotReopenInTheApp() {
        host.onAlert(water, true);
        host.onHandled();
        host.onResume();
        assertTrue(started.isEmpty());
    }

    @Test public void lateStatusFromAnOldSessionIsDropped() {
        host.onResume();
        host.onAlert(water, false);
        Consumer<String> old = status;
        old.accept("سامعك");
        host.onPause();
        old.accept("late");
        assertEquals(List.of("سامعك"), shown);
    }
}
