package app.dayrhythm.mobile;

import java.util.Arrays;

/** The last 2.5 s of the microphone, and the newest word in it. Pure Java, not thread safe. */
final class VoiceRing {
    private static final int BLOCK = VoiceFeatures.SAMPLE_RATE / 100; // 10 ms
    private static final int BLOCKS = 250;
    // Same margins as the enrollment recordings: 200 ms before the word and 300 ms after it.
    private static final int LEAD = 20, TAIL = 30;
    private static final int JOIN = 20;       // «تأجيل» has short gaps inside
    private static final int MIN_VOICED = 12; // shorter than 120 ms is a click
    private static final int RECENT = 150;
    private static final int OPEN = 10;       // sound in the last 100 ms means the word may go on

    private final short[] pcm = new short[BLOCKS * BLOCK];

    void add(short[] frame, int n) {
        int count = Math.min(n, pcm.length);
        System.arraycopy(pcm, count, pcm, 0, pcm.length - count);
        System.arraycopy(frame, n - count, pcm, pcm.length - count, count);
    }

    boolean open() {
        boolean[] loud = loud();
        for (int i = BLOCKS - OPEN; i < BLOCKS; i++) if (loud[i]) return true;
        return false;
    }

    /**
     * A copy of the newest sound that can be a voice, or null. A click, hiss or high beep after the word is
     * skipped. Whose voice it is, is not decided here.
     */
    short[] word() {
        boolean[] loud = loud();
        for (int last = BLOCKS - 1; last >= 0; ) {
            if (!loud[last]) {
                last--;
                continue;
            }
            int first = last, voiced = 1;
            for (int i = last - 1; i >= 0 && first - i <= JOIN; i--) {
                if (!loud[i]) continue;
                first = i;
                voiced++;
            }
            if (voiced >= MIN_VOICED) {
                int from = Math.max(0, first - LEAD), to = Math.min(BLOCKS, last + 1 + TAIL);
                short[] word = Arrays.copyOfRange(pcm, from * BLOCK, to * BLOCK);
                if (VoiceClip.speechLike(word)) return word;
                Arrays.fill(word, (short) 0);
            }
            last = first - 1;
        }
        // A steady ring under the voice hides its edges. The voice check still decides on the last 1.5 s.
        short[] recent = Arrays.copyOfRange(pcm, pcm.length - RECENT * BLOCK, pcm.length);
        return VoiceClip.speechLike(recent) ? recent : null;
    }

    /** Blocks clearly above the quietest fifth of the buffer. The part never filled yet does not count as quiet. */
    private boolean[] loud() {
        double[] rms = new double[BLOCKS];
        double[] heard = new double[BLOCKS];
        int count = 0;
        for (int i = 0; i < BLOCKS; i++) {
            rms[i] = VoiceFeatures.rms(pcm, i * BLOCK, BLOCK);
            if (rms[i] > 0) heard[count++] = rms[i];
        }
        Arrays.sort(heard, 0, count);
        double floor = count == 0 ? 0 : heard[count / 5];
        double gate = Math.max(AlarmVoiceSegmenter.MIN_RMS / 2, 2 * floor);
        boolean[] loud = new boolean[BLOCKS];
        for (int i = 0; i < BLOCKS; i++) loud[i] = rms[i] > gate;
        return loud;
    }

    void wipe() {
        Arrays.fill(pcm, (short) 0);
    }
}
