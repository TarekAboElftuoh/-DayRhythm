package app.dayrhythm.mobile;

import java.util.Arrays;

/** The last 2.5 s of the microphone, to tell whether a word is still going on. Pure Java, not thread safe. */
final class VoiceRing {
    static final int SAMPLE_RATE = 16_000;
    private static final int BLOCK = SAMPLE_RATE / 100; // 10 ms
    private static final int BLOCKS = 250;
    private static final int OPEN = 10;                 // sound in the last 100 ms means the word may go on
    /** VOICE_RECOGNITION has no automatic gain, so arm's-length speech is near RMS 100. */
    private static final double MIN_RMS = 45;

    private final short[] pcm = new short[BLOCKS * BLOCK];

    void add(short[] frame, int n) {
        int count = Math.min(n, pcm.length);
        System.arraycopy(pcm, count, pcm, 0, pcm.length - count);
        System.arraycopy(frame, n - count, pcm, pcm.length - count, count);
    }

    /** Clearly above the quietest fifth of the buffer. The part never filled yet does not count as quiet. */
    boolean open() {
        double[] heard = new double[BLOCKS];
        int count = 0;
        for (int i = 0; i < BLOCKS; i++) {
            double level = rms(pcm, i * BLOCK, BLOCK);
            if (level > 0) heard[count++] = level;
        }
        Arrays.sort(heard, 0, count);
        double gate = Math.max(MIN_RMS, count == 0 ? 0 : 2 * heard[count / 5]);
        for (int i = BLOCKS - OPEN; i < BLOCKS; i++) if (rms(pcm, i * BLOCK, BLOCK) > gate) return true;
        return false;
    }

    static double rms(short[] pcm, int offset, int length) {
        double sum = 0, squares = 0;
        for (int i = offset; i < offset + length; i++) {
            sum += pcm[i];
            squares += (double) pcm[i] * pcm[i];
        }
        double mean = sum / length; // a microphone offset is not sound
        return Math.sqrt(Math.max(0, squares / length - mean * mean));
    }

    void wipe() {
        Arrays.fill(pcm, (short) 0);
    }
}
