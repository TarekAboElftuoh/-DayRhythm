package app.dayrhythm.mobile;

import org.junit.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;

import app.dayrhythm.mobile.AlarmVoiceEngine.Command;
import static org.junit.Assert.*;

/** The ring is lowered only around a possible word, never for the whole listening window. */
public class AlarmVoiceDuckTest {
    private static final long FIRED = 1000;
    private long now = FIRED;
    private boolean eligible = true, low;
    private long lowMs;
    private final List<Long> ducks = new ArrayList<>();
    private final List<Boolean> lowWhileScoring = new ArrayList<>();

    private interface Room { boolean loud(long sinceFire); }

    private final AlarmVoiceEngine engine = new AlarmVoiceEngine() {
        public String modelId() { return "test"; }
        public byte[] enroll(Map<Command, List<short[]>> samples) { throw new AssertionError(); }
        public Score score(short[] pcm, byte[] print) {
            lowWhileScoring.add(low);
            return new Score(Command.DONE, 0f, 0f, 0f);
        }
        public void close() {}
    };

    /** Listens for the full window on a virtual clock, 20 ms per read. */
    private void listen(Room room) throws Exception {
        AlarmMicSource mic = new AlarmMicSource() {
            public boolean start() { return true; }
            public boolean silenced() { return false; }
            public void close() {}
            public int read(short[] frame) {
                boolean loud = room.loud(now - FIRED);
                for (int i = 0; i < frame.length; i++) frame[i] = (short) (loud ? (i % 2 == 0 ? 3000 : -3000) : 0);
                if (low) lowMs += 20;
                now += 20;
                return frame.length;
            }
        };
        AlarmVoiceSession session = new AlarmVoiceSession(9, FIRED, new AtomicBoolean(), () -> now,
                command -> eligible ? null : VoiceExit.KIND, line -> {}, () -> {});
        assertTrue(session.open(mic));
        assertNull(session.listen(engine, new byte[]{1}, lower -> {
            assertNotEquals("no repeated call", low, lower);
            low = lower;
            if (lower) ducks.add(now - FIRED);
        }));
        assertFalse("always ends at full volume", low);
    }

    @Test public void silentMinuteNeverLowersTheRing() throws Exception {
        listen(t -> false);
        assertEquals(60_000, now - FIRED);
        assertEquals(0, ducks.size());
    }

    @Test public void oneWordLowersOnceAndRestoresBeforeScoring() throws Exception {
        listen(t -> t >= 5000 && t < 5500);
        assertEquals(1, ducks.size());
        assertTrue("starts with the word", ducks.get(0) >= 5000 && ducks.get(0) <= 5060);
        assertTrue("lasted " + lowMs, lowMs <= 900);
        assertEquals(List.of(false), lowWhileScoring);
    }

    @Test public void steadyNoiseIsNotSpeechForever() throws Exception {
        listen(t -> t >= 2000);
        assertEquals(1, ducks.size());
        assertTrue("lasted " + lowMs, lowMs <= AlarmVoiceAudio.MAX_DUCK_MS);
    }

    @Test public void ringEchoCannotKeepTheRingLow() throws Exception {
        for (long ring : new long[]{500, 1000, 2180, 2900}) {
            now = FIRED;
            lowMs = 0;
            ducks.clear();
            listen(t -> t % (ring + 1900) < ring);
            for (int i = 1; i < ducks.size(); i++) {
                assertTrue(ducks.get(i) - ducks.get(i - 1) >= AlarmVoiceSession.DUCK_REST_MS);
            }
            assertTrue("ring " + ring + " low for " + lowMs, lowMs <= 60_000 / 4);
        }
    }

    @Test public void wordsDuringTheRestAreStillScored() throws Exception {
        listen(t -> (t >= 1000 && t < 1500) || (t >= 3000 && t < 3500));
        assertEquals(1, ducks.size());
        assertEquals(2, lowWhileScoring.size());
    }

    @Test public void eligibilityIsStillCheckedDuringSilence() throws Exception {
        listen(t -> {
            if (t >= 3000) eligible = false;
            return false;
        });
        assertTrue("stopped at " + (now - FIRED), now - FIRED <= 3600);
    }

    @Test public void losingEligibilityMidWordRestoresTheRing() throws Exception {
        listen(t -> {
            if (t >= 1200) eligible = false;
            return t >= 1000;
        });
        assertEquals(1, ducks.size());
        assertTrue(now - FIRED <= 1800);
    }
}
