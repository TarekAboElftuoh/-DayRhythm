package app.dayrhythm.mobile;

import org.junit.Test;

import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

/** Mic frames to command, the way a session runs it, with room noise around and under the word. */
public class VoiceChainTest {
    private static final double[] ROOMS = {30, 100, 200};

    private static Map<AlarmVoiceEngine.Command, List<float[][]>> templates() {
        double[][][] words = {VoiceTestAudio.DONE, VoiceTestAudio.SNOOZE, VoiceTestAudio.DISMISS};
        double[][] takes = {{1, 1, 130}, {0.9, 0.7, 127}, {1.1, 1.3, 134}, {0.95, 0.9, 132}, {1.05, 1.1, 128}};
        Map<AlarmVoiceEngine.Command, List<float[][]>> out = new EnumMap<>(AlarmVoiceEngine.Command.class);
        for (AlarmVoiceEngine.Command command : AlarmVoiceEngine.Command.values()) {
            List<float[][]> list = new ArrayList<>();
            for (int i = 0; i < takes.length; i++) {
                list.add(VoiceFeatures.extract(VoiceTestAudio.word(words[command.ordinal()],
                        takes[i][0], takes[i][1], takes[i][2], command.ordinal() * 10L + i)));
            }
            out.put(command, list);
        }
        return out;
    }

    /** One second of room, the word with the same room under it, one more second, in 20 ms reads. */
    private static AlarmVoiceEngine.Command hear(double[][] word, double room, long seed) {
        short[] spoken = VoiceTestAudio.word(word, 1, 1, 131, seed);
        short[] under = VoiceTestAudio.noise(spoken.length / 16 + 1, room, seed + 1);
        for (int i = 0; i < spoken.length; i++) {
            spoken[i] = (short) Math.max(-32768, Math.min(32767, spoken[i] + under[i]));
        }
        short[] pcm = VoiceTestAudio.join(VoiceTestAudio.noise(1000, room, seed + 2), spoken,
                VoiceTestAudio.noise(1000, room, seed + 3));
        AlarmVoiceSegmenter segmenter = new AlarmVoiceSegmenter();
        Map<AlarmVoiceEngine.Command, List<float[][]>> templates = templates();
        AlarmVoiceEngine.Command heard = null;
        short[] frame = new short[320];
        for (int at = 0; at + 320 <= pcm.length; at += 320) {
            System.arraycopy(pcm, at, frame, 0, 320);
            short[] utterance = segmenter.push(frame, 320);
            if (utterance == null) continue;
            float[][] features = VoiceFeatures.extract(utterance);
            VoiceTemplateMatcher.Match m = VoiceTemplateMatcher.match(features, templates);
            System.out.println("room " + room + " frames " + (features == null ? 0 : features.length) + " " + m);
            if (m != null) {
                heard = AlarmVoiceDecision.accept(
                        new AlarmVoiceEngine.Score(m.best(), m.command(), m.runnerUp(), 0.9f));
            }
        }
        return heard;
    }

    @Test public void hearsEachCommandInAQuietRoom() {
        for (double room : ROOMS) {
            assertEquals("room " + room, AlarmVoiceEngine.Command.DONE, hear(VoiceTestAudio.DONE, room, 40));
            assertEquals("room " + room, AlarmVoiceEngine.Command.SNOOZE, hear(VoiceTestAudio.SNOOZE, room, 50));
            assertEquals("room " + room, AlarmVoiceEngine.Command.DISMISS, hear(VoiceTestAudio.DISMISS, room, 60));
        }
    }

    @Test public void stillRejectsAnotherWordAndANoiseBurst() {
        double[][] burst = {{500, 0, 3500, 1}};
        for (double room : ROOMS) {
            for (int seed = 0; seed < 3; seed++) {
                assertNull("other, room " + room, hear(VoiceTestAudio.OTHER, room, 70 + seed));
                assertNull("burst, room " + room, hear(burst, room, 80 + seed));
            }
        }
    }
}
