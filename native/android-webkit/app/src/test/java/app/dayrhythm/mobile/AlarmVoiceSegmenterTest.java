package app.dayrhythm.mobile;

import org.junit.Test;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

public class AlarmVoiceSegmenterTest {
    private static final short[] WORD = VoiceTestAudio.word(VoiceTestAudio.DONE, 1, 1, 130, 7);

    private static short[] quiet(int milliseconds) {
        return VoiceTestAudio.noise(milliseconds, 30, 11);
    }

    /** Feeds pcm in chunks, reusing one oversized buffer the way a mic loop does. */
    private static List<short[]> feed(AlarmVoiceSegmenter segmenter, short[] pcm, int chunk) {
        List<short[]> found = new ArrayList<>();
        short[] buffer = new short[chunk + 64];
        for (int at = 0; at < pcm.length; at += chunk) {
            int n = Math.min(chunk, pcm.length - at);
            Arrays.fill(buffer, (short) 20_000);       // anything past n must be ignored
            System.arraycopy(pcm, at, buffer, 0, n);
            short[] utterance = segmenter.push(buffer, n);
            if (utterance != null) found.add(utterance);
        }
        short[] left;
        while ((left = segmenter.push(buffer, 0)) != null) found.add(left);
        return found;
    }

    @Test public void cutsOneWordAndKeepsTheLeadIn() {
        List<short[]> found = feed(new AlarmVoiceSegmenter(), VoiceTestAudio.join(quiet(800), WORD, quiet(800)), 320);
        assertEquals(1, found.size());
        short[] utterance = found.get(0);
        // 200 ms lead-in + the word + 300 ms tail.
        assertTrue("length " + utterance.length, utterance.length >= WORD.length + 6400);
        assertTrue(utterance.length <= WORD.length + 9600);
        for (int i = 0; i < 3000; i++) assertTrue("lead-in is quiet", Math.abs(utterance[i]) < 200);
    }

    @Test public void chunkSizeDoesNotMatter() {
        short[] pcm = VoiceTestAudio.join(quiet(500), WORD, quiet(500));
        short[] expected = feed(new AlarmVoiceSegmenter(), pcm, 160).get(0);
        for (int chunk : new int[] {1, 97, 1024, pcm.length}) {
            List<short[]> found = feed(new AlarmVoiceSegmenter(), pcm, chunk);
            assertEquals("chunk " + chunk, 1, found.size());
            assertArrayEquals("chunk " + chunk, expected, found.get(0));
        }
    }

    @Test public void cutsTwoWordsApart() {
        short[] pcm = VoiceTestAudio.join(quiet(500), WORD, quiet(700), WORD, quiet(500));
        assertEquals(2, feed(new AlarmVoiceSegmenter(), pcm, 320).size());
        assertEquals(2, feed(new AlarmVoiceSegmenter(), pcm, pcm.length).size());
    }

    @Test public void hearsASoftShortWordAtArmsLength() {
        // «تم» without automatic gain: a 40 ms burst, then a fade that is mostly under the opening gate.
        for (double gain : new double[] {0.06, 0.1, 0.3}) {
            short[] soft = VoiceTestAudio.word(new double[][] {{50, 750, 1300, 1}, {60, 500, 1100, 0.6},
                    {110, 280, 1000, 0.45}}, 1, gain, 210, 7);
            short[] room = VoiceTestAudio.noise(800, 10, 11);
            assertEquals("gain " + gain, 1, feed(new AlarmVoiceSegmenter(), VoiceTestAudio.join(room, soft, room), 320).size());
        }
    }

    @Test public void ignoresSilenceAndClicks() {
        short[] click = VoiceTestAudio.noise(60, 6000, 2);
        short[] pcm = VoiceTestAudio.join(quiet(1000), click, quiet(1000));
        assertEquals(0, feed(new AlarmVoiceSegmenter(), pcm, 320).size());
    }

    @Test public void dropsALongSoundThenListensAgain() {
        short[] ring = VoiceTestAudio.noise(8000, 3000, 4);
        short[] pcm = VoiceTestAudio.join(quiet(500), ring, quiet(1000), WORD, quiet(500));
        List<short[]> found = feed(new AlarmVoiceSegmenter(), pcm, 320);
        assertEquals(1, found.size());
        assertTrue(found.get(0).length < WORD.length + 9600);
    }

    @Test public void recoversWhenTheRoomStaysNoisy() {
        short[] hum = VoiceTestAudio.noise(12_000, 600, 5);
        short[] loudWord = VoiceTestAudio.word(VoiceTestAudio.DONE, 1, 2.5, 130, 7);
        short[] after = VoiceTestAudio.noise(1000, 600, 6);
        List<short[]> found = feed(new AlarmVoiceSegmenter(), VoiceTestAudio.join(hum, loudWord, after), 320);
        assertEquals(1, found.size());
    }

    @Test public void toleratesNoFrame() {
        AlarmVoiceSegmenter segmenter = new AlarmVoiceSegmenter();
        segmenter.push(null, 320);
        segmenter.push(new short[10], -1);
        segmenter.push(new short[10], 500);
    }
}
