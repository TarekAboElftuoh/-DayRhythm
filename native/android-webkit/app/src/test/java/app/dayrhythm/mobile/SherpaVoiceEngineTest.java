package app.dayrhythm.mobile;

import org.junit.Test;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;

import app.dayrhythm.mobile.AlarmVoiceEngine.Command;
import app.dayrhythm.mobile.AlarmVoiceDecision.Reason;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

/** Real voiceprint, fake speaker model. The native library is never loaded here. */
public class SherpaVoiceEngineTest {
    private static final double[][][] WORDS = {VoiceTestAudio.DONE, VoiceTestAudio.SNOOZE, VoiceTestAudio.DISMISS};

    private static final class Voice implements SherpaVoiceEngine.Embedder {
        float[] next = {3, 0, 0, 0};
        Runnable during = () -> {};
        int closed, calls;
        final java.util.Set<Integer> lengths = new java.util.TreeSet<>();

        @Override public int dimensions() {
            if (closed > 0) throw new AssertionError("native memory used after release");
            return 4;
        }

        @Override public float[] embed(short[] pcm) {
            if (closed > 0) throw new AssertionError("native memory used after release");
            calls++;
            lengths.add(pcm.length);
            during.run();
            return next == null ? null : next.clone();
        }

        @Override public void close() { closed++; }
    }

    private final Voice voice = new Voice();
    private final SherpaVoiceEngine engine = new SherpaVoiceEngine(voice);

    private static Map<Command, List<short[]>> clips() {
        Map<Command, List<short[]>> out = new EnumMap<>(Command.class);
        for (Command command : Command.values()) {
            List<short[]> list = new ArrayList<>();
            for (int i = 0; i < 5; i++) {
                list.add(VoiceTestAudio.word(WORDS[command.ordinal()], 0.95 + 0.025 * i, 1, 127 + i, i));
            }
            out.put(command, list);
        }
        return out;
    }

    private static short[] say(Command command) {
        return VoiceTestAudio.word(WORDS[command.ordinal()], 1, 1, 131, 90);
    }

    private static void assertNoScore(float cosine) {
        assertTrue(Float.isNaN(cosine));
    }

    @Test public void acceptsTheOwnerSayingEachCommand() {
        byte[] print = engine.enroll(clips());
        for (Command command : Command.values()) {
            float cosine = engine.speaker(say(command), print, command);
            assertEquals(1f, cosine, 1e-5f);
            assertEquals(Reason.MATCH, AlarmVoiceDecision.voice(command, cosine));
        }
    }

    @Test public void anotherVoiceNeverPassesTheDecision() {
        byte[] print = engine.enroll(clips());
        // Cosine to the owner: 0.49, 0 and -1. The gate is 0.50, and 0.60 for إلغاء.
        for (float[] other : new float[][] {{0.49f, 0.8717f, 0, 0}, {0, 1, 0, 0}, {-1, 0, 0, 0}}) {
            voice.next = other;
            for (Command command : Command.values()) {
                float cosine = engine.speaker(say(command), print, command);
                assertEquals(other[0], cosine, 1e-3f);
                assertEquals(Reason.SPEAKER, AlarmVoiceDecision.voice(command, cosine));
            }
        }
        voice.next = new float[] {0.55f, 0.8352f, 0, 0};
        assertEquals(Reason.MATCH, AlarmVoiceDecision.voice(Command.DONE,
                engine.speaker(say(Command.DONE), print, Command.DONE)));
        assertEquals(Reason.SPEAKER, AlarmVoiceDecision.voice(Command.DISMISS,
                engine.speaker(say(Command.DISMISS), print, Command.DISMISS)));
    }

    @Test public void enrollmentAndAlarmsGiveTheModelTheSameSafeLength() {
        byte[] print = engine.enroll(clips());
        assertEquals(java.util.Set.of(24_000), voice.lengths);
        engine.speaker(say(Command.DONE), print, Command.DONE);
        assertEquals(java.util.Set.of(24_000), voice.lengths);
    }

    @Test public void theFeatureChangeRetiresOldVoiceprints() {
        assertTrue(!"campplus-53cab20ba8f2+mfcc12-v1".equals(engine.modelId()));
        byte[] old = engine.enroll(clips());
        old[3] = 0x31; // "DRV1"
        assertNoScore(engine.speaker(say(Command.DONE), old, Command.DONE));
    }

    @Test public void voiceprintsSavedBeforeThisVersionStayValid() {
        assertEquals("campplus-53cab20ba8f2+cmvn24-pad15-recog-v2", engine.modelId());
        assertArrayEquals(new byte[]{0x44, 0x52, 0x56, 0x32}, Arrays.copyOf(engine.enroll(clips()), 4));
    }

    @Test public void aWordThatWasNeverEnrolledIsComparedWithTheAverageVoice() {
        int[] call = {0};
        voice.during = () -> { // a different vector per command, five takes each
            voice.next = new float[4];
            voice.next[call[0]++ / 5] = 1;
        };
        byte[] print = engine.enroll(clips());
        voice.during = () -> {};
        voice.next = new float[]{1, 1, 1, 0};
        assertEquals(1f, engine.speaker(say(Command.DONE), print, Command.DONE), 1e-5f);
        voice.next = new float[]{1, 0, 0, 0};
        assertEquals("its own command", 1f, engine.speaker(say(Command.DONE), print, Command.DONE), 1e-5f);
        assertEquals("the average", 0.577f, engine.speaker(say(Command.DONE), print, Command.SNOOZE), 1e-3f);
    }

    @Test public void anUnusableVoiceVectorIsNoScore() {
        byte[] print = engine.enroll(clips());
        for (float[] bad : new float[][] {null, {}, {1, 0, 0}, {0, 0, 0, 0}, {Float.NaN, 0, 0, 0},
                {Float.POSITIVE_INFINITY, 0, 0, 0}}) {
            voice.next = bad;
            assertNoScore(engine.speaker(say(Command.DONE), print, Command.DONE));
            assertThrows(IllegalArgumentException.class, () -> engine.enroll(clips()));
        }
    }

    @Test public void silenceAndDamagedVoiceprintsSkipTheModel() {
        byte[] print = engine.enroll(clips());
        int before = voice.calls;
        assertNoScore(engine.speaker(null, print, Command.DONE));
        assertNoScore(engine.speaker(new short[0], print, Command.DONE));
        assertNoScore(engine.speaker(say(Command.DONE), null, Command.DONE));
        assertNoScore(engine.speaker(say(Command.DONE), new byte[0], Command.DONE));
        for (int cut : new int[] {1, 7, 8, 20, print.length / 2, print.length - 1}) {
            assertNoScore(engine.speaker(say(Command.DONE), Arrays.copyOf(print, cut), Command.DONE));
        }
        assertNoScore(engine.speaker(say(Command.DONE), Arrays.copyOf(print, print.length + 1), Command.DONE));
        byte[] magic = print.clone(), size = print.clone(), nan = print.clone(), frames = print.clone();
        magic[0]++;
        size[7]++;
        nan[8] = 0x7f;
        nan[9] = (byte) 0xc0;
        frames[8 + 16] = 0x7f; // the first template's frame count
        for (byte[] bad : new byte[][] {magic, size, nan, frames}) assertNoScore(engine.speaker(say(Command.DONE), bad, Command.DONE));
        assertEquals(before, voice.calls);
        assertEquals(1f, engine.speaker(say(Command.DONE), print, Command.DONE), 1e-5f);
    }

    @Test public void enrollmentNeedsFiveUsableClipsOfEveryCommand() {
        assertThrows(IllegalArgumentException.class, () -> engine.enroll(null));
        Map<Command, List<short[]>> four = clips(), missing = clips(), silent = clips();
        four.get(Command.SNOOZE).remove(0);
        missing.remove(Command.DISMISS);
        silent.get(Command.DISMISS).set(4, new short[8000]);
        for (Map<Command, List<short[]>> bad : List.of(four, missing, silent)) {
            assertThrows(IllegalArgumentException.class, () -> engine.enroll(bad));
        }
    }

    @Test public void closeIsIdempotentAndNothingRunsAfterIt() {
        byte[] print = engine.enroll(clips());
        engine.close();
        engine.close();
        assertEquals(1, voice.closed);
        assertNoScore(engine.speaker(say(Command.DONE), print, Command.DONE));
        assertThrows(IllegalStateException.class, () -> engine.enroll(clips()));
        assertEquals(1, voice.closed);
    }

    @Test public void closeDuringAScoreDropsTheResultWithoutWaiting() {
        byte[] print = engine.enroll(clips());
        voice.during = () -> {
            Thread other = new Thread(engine::close);
            other.start();
            try {
                other.join(2000);
            } catch (InterruptedException e) {
                throw new AssertionError(e);
            }
            assertTrue("close() must not wait for the score", !other.isAlive());
            assertEquals("still in use", 0, voice.closed);
        };
        assertNoScore(engine.speaker(say(Command.DONE), print, Command.DONE));
        assertEquals(1, voice.closed);
    }
}
