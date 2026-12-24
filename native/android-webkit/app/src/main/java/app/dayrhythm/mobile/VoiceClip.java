package app.dayrhythm.mobile;

import java.util.Arrays;
import java.util.Random;

/** Checks and shapes one cut-out utterance. Enrollment and alarms use the same rules. Pure Java. */
final class VoiceClip {
    /** CAM++ pools in 2 s blocks. A last block of 0.02 to 0.9 s distorts the voice vector, so it is filled to 1.5 s. */
    private static final int BLOCK = 2 * VoiceFeatures.SAMPLE_RATE, SAFE = BLOCK * 3 / 4;
    private static final int EDGE = VoiceFeatures.SAMPLE_RATE / 10;

    private static final int FRAME = 640, SHIFT = 320;                // 40 ms every 20 ms
    private static final int MIN_LAG = 40, MAX_LAG = 228;             // 400 Hz down to 70 Hz
    private static final int MIN_VOICED_FRAMES = 5;
    private static final double MIN_PERIODIC = 0.5, MAX_CROSSINGS = 0.3;

    private VoiceClip() {}

    /** Length the speaker model gets for a clip of this many samples. */
    static int speakerLength(int samples) {
        int rest = samples % BLOCK;
        return samples > 0 && (rest == 0 || rest >= SAFE) ? samples : samples - rest + SAFE;
    }

    /**
     * A copy for the speaker model, filled at the end with faint noise at the level of the clip's quieter edge.
     * Not zeros: digital silence would shift the model's own mean. The same clip always gives the same copy.
     */
    static short[] forSpeaker(short[] pcm) {
        short[] out = Arrays.copyOf(pcm, speakerLength(pcm.length));
        int edge = Math.min(EDGE, pcm.length);
        double level = edge == 0 ? 1 : Math.max(1, Math.min(VoiceFeatures.rms(pcm, 0, edge),
                VoiceFeatures.rms(pcm, pcm.length - edge, edge)));
        Random noise = new Random(1);
        for (int i = pcm.length; i < out.length; i++) {
            out[i] = (short) Math.max(-32768, Math.min(32767, Math.round(noise.nextGaussian() * level)));
        }
        return out;
    }

    /**
     * False only for sounds that cannot be a word: hiss, clicks and high tones, which never repeat at the pitch of
     * a voice. Some rings are chords and still pass. The word and speaker checks reject those.
     */
    static boolean speechLike(short[] pcm) {
        if (pcm == null || pcm.length < FRAME) return false;
        double peak = 0;
        for (int at = 0; at + FRAME <= pcm.length; at += SHIFT) peak = Math.max(peak, VoiceFeatures.rms(pcm, at, FRAME));
        int voiced = 0;
        for (int at = 0; at + FRAME <= pcm.length; at += SHIFT) {
            if (VoiceFeatures.rms(pcm, at, FRAME) >= peak * 0.1 && voiced(pcm, at) && ++voiced >= MIN_VOICED_FRAMES) return true;
        }
        return false;
    }

    /** The first strong repeat after the waveform turns over must sit between 70 and 400 Hz. */
    private static boolean voiced(short[] pcm, int at) {
        double mean = 0;
        for (int i = 0; i < FRAME; i++) mean += pcm[at + i];
        mean /= FRAME;
        int crossings = 0;
        for (int i = 1; i < FRAME; i++) if (pcm[at + i] > mean != pcm[at + i - 1] > mean) crossings++;
        if (crossings > MAX_CROSSINGS * FRAME) return false;
        double[] match = new double[MAX_LAG + 1];
        double best = 0;
        boolean turned = false;
        for (int lag = 1; lag <= MAX_LAG; lag++) {
            double product = 0, left = 0, right = 0;
            for (int i = 0; i + lag < FRAME; i++) {
                double a = pcm[at + i] - mean, b = pcm[at + i + lag] - mean;
                product += a * b;
                left += a * a;
                right += b * b;
            }
            double value = product / Math.sqrt(left * right + 1);
            turned |= value < 0;
            match[lag] = turned ? value : 0;
            best = Math.max(best, match[lag]);
        }
        if (best < MIN_PERIODIC) return false;
        int first = 1;
        while (match[first] < 0.9 * best) first++;
        while (first < MAX_LAG && match[first + 1] > match[first]) first++;
        return first >= MIN_LAG;
    }
}
