package app.dayrhythm.mobile;

import org.junit.BeforeClass;
import org.junit.Test;

import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;

import static app.dayrhythm.mobile.AlarmVoiceEngine.Command.DISMISS;
import static app.dayrhythm.mobile.AlarmVoiceEngine.Command.DONE;
import static app.dayrhythm.mobile.AlarmVoiceEngine.Command.SNOOZE;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

public class VoiceTemplateMatcherTest {
    /** {tempo, gain, pitch} of the five enrolled takes. */
    private static final double[][] TAKES = {{1, 1, 130}, {0.9, 0.7, 127}, {1.1, 1.3, 134},
            {0.95, 0.9, 132}, {1.05, 1.1, 128}};
    /** Takes never enrolled: faster, slower, quieter, higher. */
    private static final double[][] QUERIES = {{1, 1, 131}, {0.85, 0.5, 125}, {1.18, 1.5, 137}, {1, 0.3, 130}};

    private static final Map<AlarmVoiceEngine.Command, List<float[][]>> TEMPLATES =
            new EnumMap<>(AlarmVoiceEngine.Command.class);

    @BeforeClass public static void enroll() {
        put(DONE, VoiceTestAudio.DONE);
        put(SNOOZE, VoiceTestAudio.SNOOZE);
        put(DISMISS, VoiceTestAudio.DISMISS);
    }

    private static void put(AlarmVoiceEngine.Command command, double[][] word) {
        List<float[][]> list = new ArrayList<>();
        for (int i = 0; i < TAKES.length; i++) {
            list.add(VoiceFeatures.extract(
                    VoiceTestAudio.word(word, TAKES[i][0], TAKES[i][1], TAKES[i][2], command.ordinal() * 10L + i)));
        }
        TEMPLATES.put(command, list);
    }

    private static VoiceTemplateMatcher.Match match(short[] pcm) {
        return VoiceTemplateMatcher.match(VoiceFeatures.extract(pcm), TEMPLATES);
    }

    /** The decision with a speaker score that passes, so only the word is under test. */
    private static AlarmVoiceEngine.Command decide(VoiceTemplateMatcher.Match m) {
        return m == null ? null : AlarmVoiceDecision.accept(
                new AlarmVoiceEngine.Score(m.best(), m.command(), m.runnerUp(), 0.9f));
    }

    private static void assertHears(AlarmVoiceEngine.Command expected, double[][] word) {
        for (int i = 0; i < QUERIES.length; i++) {
            VoiceTemplateMatcher.Match m = match(
                    VoiceTestAudio.word(word, QUERIES[i][0], QUERIES[i][1], QUERIES[i][2], 900 + i));
            assertEquals("query " + i + " " + m, expected, decide(m));
        }
    }

    @Test public void hearsDone() {
        assertHears(DONE, VoiceTestAudio.DONE);
    }

    @Test public void hearsSnooze() {
        assertHears(SNOOZE, VoiceTestAudio.SNOOZE);
    }

    @Test public void hearsDismiss() {
        assertHears(DISMISS, VoiceTestAudio.DISMISS);
    }

    @Test public void rejectsAnotherWordAndNoise() {
        for (int seed = 0; seed < 5; seed++) {
            assertNull(decide(match(VoiceTestAudio.word(VoiceTestAudio.OTHER, 1, 1, 130, seed))));
            assertNull(decide(match(VoiceTestAudio.noise(600, 4000, seed))));
        }
    }

    @Test public void shortAndSilentClipsHaveNoFeatures() {
        assertNull(VoiceFeatures.extract(null));
        assertNull(VoiceFeatures.extract(new short[0]));
        assertNull(VoiceFeatures.extract(new short[16_000]));
        assertNull(VoiceFeatures.extract(VoiceTestAudio.noise(600, 40, 1)));
        assertNull(VoiceFeatures.extract(VoiceTestAudio.noise(100, 4000, 1)));
    }

    @Test public void leadInAndTailDoNotChangeTheWord() {
        short[] word = VoiceTestAudio.word(VoiceTestAudio.DONE, 1, 1, 130, 3);
        short[] padded = VoiceTestAudio.join(new short[3200], word, new short[4800]);
        assertEquals(DONE, decide(match(padded)));
    }

    @Test public void featuresAreNormalizedCepstraWithTheirSlopes() {
        float[][] frames = VoiceFeatures.extract(VoiceTestAudio.word(VoiceTestAudio.SNOOZE, 1, 1, 130, 3));
        assertEquals(24, VoiceFeatures.COEFFICIENTS);
        double slopes = 0;
        for (int c = 0; c < 24; c++) {
            double sum = 0, squares = 0;
            for (float[] frame : frames) {
                assertEquals(24, frame.length);
                sum += frame[c];
                squares += frame[c] * frame[c];
                if (c >= 12) slopes += Math.abs(frame[c]);
            }
            assertEquals("mean of " + c, 0, sum / frames.length, 1e-4);
            assertTrue("spread of " + c, squares / frames.length <= 1.001);
        }
        assertTrue("slopes are filled in", slopes / frames.length / 12 > 0.3);
    }

    @Test public void aNoisierRoomAndADullerMicrophoneStillMatchTheQuietEnrollment() {
        double[][][] words = {VoiceTestAudio.DONE, VoiceTestAudio.SNOOZE, VoiceTestAudio.DISMISS};
        for (AlarmVoiceEngine.Command command : AlarmVoiceEngine.Command.values()) {
            short[] pcm = VoiceTestAudio.word(words[command.ordinal()], 1, 1, 131, 90);
            short[] room = VoiceTestAudio.noise(pcm.length / 16 + 1, 60, 5);
            double previous = 0;
            for (int i = 0; i < pcm.length; i++) {
                previous = 0.6 * pcm[i] + 0.4 * previous; // a softer top end
                pcm[i] = (short) (previous + room[i]);
            }
            VoiceTemplateMatcher.Match m = match(pcm);
            assertEquals(m.toString(), command, decide(m));
            assertNull("the right word in another voice", AlarmVoiceDecision.accept(
                    new AlarmVoiceEngine.Score(m.best(), m.command(), m.runnerUp(), 0.49f)));
        }
    }

    @Test public void needsEveryCommandEnrolled() {
        Map<AlarmVoiceEngine.Command, List<float[][]>> partial = new EnumMap<>(TEMPLATES);
        partial.remove(DISMISS);
        float[][] clip = TEMPLATES.get(DONE).get(0);
        assertNull(VoiceTemplateMatcher.match(clip, partial));
        partial.put(DISMISS, TEMPLATES.get(DISMISS).subList(0, 1));
        assertNull(VoiceTemplateMatcher.match(clip, partial));
        assertNull(VoiceTemplateMatcher.match(null, TEMPLATES));
    }

    @Test public void runnerUpIsAnotherCommandNotAnotherTake() {
        VoiceTemplateMatcher.Match m = VoiceTemplateMatcher.match(TEMPLATES.get(DONE).get(0), TEMPLATES);
        assertTrue(m.toString(), m.command() - m.runnerUp() > 0.2f);
    }

    @Test public void distanceIsSymmetricAndRefusesVeryDifferentLengths() {
        float[][] a = TEMPLATES.get(DONE).get(0), b = TEMPLATES.get(DONE).get(2);
        assertEquals(0, VoiceTemplateMatcher.distance(a, a), 1e-9);
        assertEquals(VoiceTemplateMatcher.distance(a, b), VoiceTemplateMatcher.distance(b, a), 1e-9);
        float[][] longer = new float[a.length * 2][VoiceFeatures.COEFFICIENTS];
        assertEquals(Double.POSITIVE_INFINITY, VoiceTemplateMatcher.distance(a, longer), 0);
    }
}
