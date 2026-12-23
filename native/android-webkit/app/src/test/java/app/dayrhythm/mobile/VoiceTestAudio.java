package app.dayrhythm.mobile;

import java.util.Random;

/** Synthetic speech-like clips: harmonics shaped by moving formants. No real voice is ever stored. */
final class VoiceTestAudio {
    /** {milliseconds, formant1, formant2, level}. A level of 0 is a gap; formant1 of 0 is hiss. */
    static final double[][] DONE = {{40, 0, 3500, 0.3}, {170, 750, 1300, 1}, {150, 280, 1000, 0.6}};
    static final double[][] SNOOZE = {{30, 0, 3500, 0.3}, {140, 750, 1300, 1}, {60, 0, 0, 0},
            {120, 0, 2600, 0.4}, {200, 320, 2300, 0.9}, {90, 400, 1500, 0.6}};
    static final double[][] DISMISS = {{130, 300, 2200, 0.8}, {90, 380, 1100, 0.6},
            {100, 0, 1500, 0.35}, {240, 700, 1150, 1}};
    /** A word that is none of the three. */
    static final double[][] OTHER = {{160, 450, 800, 1}, {110, 0, 5500, 0.5}, {180, 300, 700, 0.9},
            {90, 0, 6000, 0.4}};

    private VoiceTestAudio() {}

    /** tempo stretches time, pitch is the voice's base frequency, seed drives the background noise. */
    static short[] word(double[][] parts, double tempo, double gain, double pitch, long seed) {
        Random random = new Random(seed);
        int total = 0;
        for (double[] part : parts) total += (int) (part[0] * tempo * 16);
        short[] out = new short[total];
        int at = 0;
        double phase = 0;
        for (double[] part : parts) {
            int length = (int) (part[0] * tempo * 16);
            for (int i = 0; i < length; i++, at++) {
                phase += 2 * Math.PI * pitch / VoiceFeatures.SAMPLE_RATE;
                double sample = 0;
                if (part[3] > 0 && part[1] > 0) {
                    for (int h = 1; h * pitch < 4000; h++) {
                        double f = h * pitch;
                        sample += (bump(f, part[1], 120) + 0.7 * bump(f, part[2], 180)) * Math.sin(h * phase);
                    }
                    sample *= 3500;
                } else if (part[3] > 0) {
                    sample = Math.sin(2 * Math.PI * part[2] * at / VoiceFeatures.SAMPLE_RATE)
                            * random.nextGaussian() * 6000;
                }
                double edge = Math.min(1, Math.min(i, length - 1 - i) / 160.0);
                double value = sample * part[3] * edge * gain + random.nextGaussian() * 20;
                out[at] = (short) Math.max(-32768, Math.min(32767, value));
            }
        }
        return out;
    }

    static short[] noise(int milliseconds, double rms, long seed) {
        Random random = new Random(seed);
        short[] out = new short[milliseconds * 16];
        for (int i = 0; i < out.length; i++) {
            out[i] = (short) Math.max(-32768, Math.min(32767, random.nextGaussian() * rms));
        }
        return out;
    }

    static short[] join(short[]... clips) {
        int total = 0;
        for (short[] clip : clips) total += clip.length;
        short[] out = new short[total];
        int at = 0;
        for (short[] clip : clips) {
            System.arraycopy(clip, 0, out, at, clip.length);
            at += clip.length;
        }
        return out;
    }

    private static double bump(double f, double center, double width) {
        double d = (f - center) / width;
        return Math.exp(-0.5 * d * d) + 0.01;
    }
}
