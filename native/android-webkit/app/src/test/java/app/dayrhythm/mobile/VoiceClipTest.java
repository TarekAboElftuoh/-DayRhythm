package app.dayrhythm.mobile;

import org.junit.Test;

import java.util.Arrays;

import static org.junit.Assert.*;

public class VoiceClipTest {
    private static short[] tone(int milliseconds, double hz) {
        short[] out = new short[milliseconds * 16];
        for (int i = 0; i < out.length; i++) out[i] = (short) (3000 * Math.sin(2 * Math.PI * hz * i / 16_000));
        return out;
    }

    @Test public void noLengthReachesTheSpeakerModelInsideTheBadZone() {
        for (int samples = 0; samples <= 80_000; samples += 40) {
            int length = VoiceClip.speakerLength(samples);
            double rest = length / 16_000.0 % 2.0;
            assertTrue(samples + " became " + length, length >= samples && (rest < 0.02 || rest >= 1.5));
        }
        assertEquals("a one-second word", 24_000, VoiceClip.speakerLength(16_000));
        assertEquals("already safe", 28_000, VoiceClip.speakerLength(28_000));
        assertEquals("the longest cut clip", 56_000, VoiceClip.speakerLength(40_000));
    }

    @Test public void paddingKeepsTheWordAndAddsOnlyRoomLevelNoise() {
        short[] word = VoiceTestAudio.word(VoiceTestAudio.DONE, 1, 1, 130, 7);
        short[] clip = VoiceTestAudio.join(VoiceTestAudio.noise(200, 60, 1), word, VoiceTestAudio.noise(300, 30, 2));
        short[] out = VoiceClip.forSpeaker(clip);
        assertEquals(24_000, out.length);
        assertArrayEquals(clip, Arrays.copyOf(out, clip.length));
        assertEquals(30, VoiceFeatures.rms(out, clip.length, out.length - clip.length), 4);
        assertArrayEquals("same clip, same copy", out, VoiceClip.forSpeaker(clip));
        assertTrue(VoiceFeatures.rms(VoiceClip.forSpeaker(new short[8000]), 8000, 16_000) > 0);
        assertEquals(24_000, VoiceClip.forSpeaker(new short[0]).length);
    }

    @Test public void wordsAreSpeechAtAnyVoicePitchAndLevel() {
        for (double[][] word : new double[][][]{VoiceTestAudio.DONE, VoiceTestAudio.SNOOZE, VoiceTestAudio.DISMISS}) {
            for (double pitch : new double[]{85, 130, 210, 280}) {
                for (double gain : new double[]{0.1, 1}) {
                    short[] clip = VoiceTestAudio.join(VoiceTestAudio.noise(200, 20, 1),
                            VoiceTestAudio.word(word, 1, gain, pitch, 7), VoiceTestAudio.noise(300, 20, 2));
                    assertTrue(pitch + " x" + gain, VoiceClip.speechLike(clip));
                }
            }
        }
    }

    @Test public void hissClicksAndHighTonesAreNot() {
        assertFalse(VoiceClip.speechLike(null));
        assertFalse(VoiceClip.speechLike(new short[100]));
        assertFalse(VoiceClip.speechLike(new short[16_000]));
        for (int seed = 0; seed < 5; seed++) assertFalse(VoiceClip.speechLike(VoiceTestAudio.noise(800, 2000, seed)));
        for (double hz : new double[]{880, 1200, 2667}) assertFalse("" + hz, VoiceClip.speechLike(tone(800, hz)));
        assertFalse(VoiceClip.speechLike(VoiceTestAudio.join(new short[4000], tone(40, 200), new short[4000])));
    }
}
