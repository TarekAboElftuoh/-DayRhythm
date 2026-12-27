package app.dayrhythm.mobile;

import org.junit.Test;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

public class AlarmMicCaptureTest {
    private static class Fake implements AlarmMicCapture.Recorder {
        int started, released;
        boolean starts = true, silenced;
        Runnable onStart = () -> {};

        @Override public boolean start() {
            started++;
            onStart.run();
            return starts;
        }

        @Override public int read(short[] out) {
            if (released > 0) throw new IllegalStateException("read after release");
            return out.length;
        }

        @Override public boolean silenced() { return silenced; }
        @Override public void release() { released++; }
    }

    private final Fake fake = new Fake();
    private final AlarmMicCapture mic = new AlarmMicCapture(() -> fake);
    private final short[] frame = new short[320];

    @Test public void recordsWithoutCallProcessing() {
        assertEquals("VOICE_RECOGNITION", 6, AlarmMicCapture.SOURCE);
    }

    @Test public void readsOnlyBetweenStartAndClose() {
        assertEquals(-1, mic.read(frame));
        assertTrue(mic.start());
        assertEquals(320, mic.read(frame));
        assertFalse(mic.silenced());
        fake.silenced = true;
        assertTrue(mic.silenced());
        mic.close();
        assertEquals(-1, mic.read(frame));
        assertFalse(mic.silenced());
        mic.close();
        assertEquals(1, fake.released);
    }

    @Test public void neverOpensAfterCloseOrTwice() {
        AlarmMicCapture closed = new AlarmMicCapture(() -> fake);
        closed.close();
        assertFalse(closed.start());
        assertEquals(0, fake.started);
        assertTrue(mic.start());
        assertFalse(mic.start());
        assertEquals(1, fake.started);
        assertEquals("the live recorder is untouched", 320, mic.read(frame));
    }

    @Test public void closeDuringStartReleasesTheMicrophone() throws Exception {
        fake.onStart = () -> {
            Thread other = new Thread(mic::close);
            other.start();
            try {
                other.join(2000);
            } catch (InterruptedException e) {
                throw new AssertionError(e);
            }
            assertFalse("close() must not wait for start()", other.isAlive());
        };
        assertFalse(mic.start());
        assertEquals(1, fake.released);
        assertEquals(-1, mic.read(frame));
    }

    @Test public void aRefusedOrBrokenRecorderIsReleased() {
        fake.starts = false;
        assertFalse(mic.start());
        assertEquals(1, fake.released);
        Fake throwing = new Fake();
        throwing.onStart = () -> { throw new SecurityException("no permission"); };
        assertFalse(new AlarmMicCapture(() -> throwing).start());
        assertEquals(1, throwing.released);
        assertFalse(new AlarmMicCapture(() -> { throw new IllegalArgumentException("format"); }).start());
        assertFalse(new AlarmMicCapture(() -> null).start());
    }

    @Test public void aReadFailureIsAnErrorNotACrash() {
        Fake dying = new Fake() {
            @Override public int read(short[] out) { throw new IllegalStateException("dead"); }
            @Override public boolean silenced() { throw new IllegalStateException("dead"); }
        };
        AlarmMicCapture live = new AlarmMicCapture(() -> dying);
        assertTrue(live.start());
        assertEquals(-1, live.read(frame));
        assertTrue("unknown counts as silenced", live.silenced());
        live.close();
        assertEquals(1, dying.released);
    }
}
