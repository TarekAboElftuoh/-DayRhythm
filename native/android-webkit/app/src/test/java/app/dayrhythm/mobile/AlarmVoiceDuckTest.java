package app.dayrhythm.mobile;

import org.junit.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;

import static org.junit.Assert.*;

/** The ring is low from the first read, whatever is heard, and full again before a long ring could be slept through. */
public class AlarmVoiceDuckTest {
    private static final long FIRED = 1000;
    private long now = FIRED;
    private boolean eligible = true, low, firstReadLow, read;
    private long lowMs;
    private final List<Long> ducks = new ArrayList<>();
    private final List<Boolean> lowWhileSpeaking = new ArrayList<>();
    private long[] spoken = {};

    private interface Room { boolean loud(long sinceFire); }

    /** Listens for the full window on a virtual clock, 20 ms per read. */
    private void listen(Room room) throws Exception {
        AlarmMicSource mic = new AlarmMicSource() {
            public boolean start() { return true; }
            public boolean silenced() { return false; }
            public void close() {}
            public int read(short[] frame) {
                if (!read) firstReadLow = low;
                read = true;
                boolean loud = room.loud(now - FIRED);
                for (int i = 0; i < frame.length; i++) frame[i] = (short) (loud ? (i / 40 % 2 == 0 ? 3000 : -3000) : 0);
                if (low) lowMs += 20;
                now += 20;
                return frame.length;
            }
        };
        AlarmVoiceSession session = new AlarmVoiceSession(9, FIRED, new AtomicBoolean(), () -> now,
                command -> eligible ? null : VoiceExit.KIND, line -> {}, () -> {});
        assertTrue(session.open(mic));
        FakeSpeech speech = new FakeSpeech() {
            @Override public Event poll() {
                for (long at : spoken) if (now - FIRED == at) {
                    lowWhileSpeaking.add(low);
                    return new Event(Kind.FINAL, List.of("تم"));
                }
                return null;
            }
        };
        AlarmVoiceJudge judge = new AlarmVoiceJudge(FakeSpeech.voice(0f), new byte[]{1}, () -> now, session::active,
                text -> {}, text -> {});
        assertNull(session.listen(speech, judge, lower -> {
            low = lower;
            if (lower) ducks.add(now - FIRED);
        }));
        assertFalse("always ends at full volume", low);
    }

    private void assertLowOnlyAtTheStart() {
        assertTrue("low before the first read", firstReadLow);
        assertEquals(0L, (long) ducks.get(0));
        assertTrue("lasted " + lowMs, Math.abs(lowMs - AlarmVoiceSession.LOW_RING_MS) <= 500);
        for (int i = 1; i < ducks.size(); i++) {
            assertTrue("renewed before it expires", ducks.get(i) - ducks.get(i - 1) < AlarmVoiceAudio.MAX_DUCK_MS / 2);
        }
        assertEquals(60_000, now - FIRED);
    }

    @Test public void silenceSpeechAndNoiseAllGetTheSameQuietStart() throws Exception {
        for (Room room : new Room[]{t -> false, t -> t >= 5000 && t < 5500, t -> t >= 2000}) {
            reset();
            listen(room);
            assertLowOnlyAtTheStart();
        }
    }

    @Test public void theRingsOwnEchoNeverChangesTheVolume() throws Exception {
        for (long ring : new long[]{500, 1000, 2180, 2900}) {
            reset();
            listen(t -> t % (ring + 1900) < ring);
            assertLowOnlyAtTheStart();
        }
    }

    @Test public void wordsAreJudgedWhileLowAndLaterInTheGaps() throws Exception {
        spoken = new long[]{1600, 30_600};
        listen(t -> (t >= 1000 && t < 1500) || (t >= 30_000 && t < 30_500));
        assertEquals(List.of(true, false), lowWhileSpeaking);
    }

    private void reset() {
        now = FIRED;
        lowMs = 0;
        read = false;
        ducks.clear();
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
        assertTrue(now - FIRED <= 1800);
    }
}
