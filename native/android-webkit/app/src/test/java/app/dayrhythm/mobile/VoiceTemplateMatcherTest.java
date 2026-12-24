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

    private static double nearest(AlarmVoiceEngine.Command command, short[] pcm) {
        return TEMPLATES.get(command).stream()
                .mapToDouble(t -> VoiceTemplateMatcher.distance(VoiceFeatures.extract(pcm), t)).min().orElseThrow();
    }

    /** Enrollment asks: is this recording the same word as the ones before it? */
    @Test public void aRepeatOfTheWordIsCloserThanAnyOther() {
        double[][][] words = {VoiceTestAudio.DONE, VoiceTestAudio.SNOOZE, VoiceTestAudio.DISMISS};
        for (AlarmVoiceEngine.Command said : AlarmVoiceEngine.Command.values()) {
            for (int i = 0; i < QUERIES.length; i++) {
                short[] pcm = VoiceTestAudio.word(words[said.ordinal()], QUERIES[i][0], QUERIES[i][1], QUERIES[i][2], 900 + i);
                for (AlarmVoiceEngine.Command other : AlarmVoiceEngine.Command.values()) {
                    if (other != said) assertTrue(said + " " + other, nearest(said, pcm) < nearest(other, pcm));
                }
            }
        }
    }

    @Test public void shortAndSilentClipsHaveNoFeatures() {
        assertNull(VoiceFeatures.extract(null));
        assertNull(VoiceFeatures.extract(new short[0]));
        assertNull(VoiceFeatures.extract(new short[16_000]));
        assertNull(VoiceFeatures.extract(VoiceTestAudio.noise(600, 40, 1)));
        assertNull(VoiceFeatures.extract(VoiceTestAudio.noise(100, 4000, 1)));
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

    @Test public void distanceIsSymmetricAndRefusesVeryDifferentLengths() {
        float[][] a = TEMPLATES.get(DONE).get(0), b = TEMPLATES.get(DONE).get(2);
        assertEquals(0, VoiceTemplateMatcher.distance(a, a), 1e-9);
        assertEquals(VoiceTemplateMatcher.distance(a, b), VoiceTemplateMatcher.distance(b, a), 1e-9);
        float[][] longer = new float[a.length * 2][VoiceFeatures.COEFFICIENTS];
        assertEquals(Double.POSITIVE_INFINITY, VoiceTemplateMatcher.distance(a, longer), 0);
    }
}
