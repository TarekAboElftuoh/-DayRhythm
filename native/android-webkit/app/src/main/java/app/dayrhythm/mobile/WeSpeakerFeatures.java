package app.dayrhythm.mobile;

import java.util.Arrays;

/** Kaldi log-Mel filterbank for the WeSpeaker ResNet34-LM PCM input scale. */
final class WeSpeakerFeatures {
    static final String NORMALIZATION = "global-mean";
    private static final int BINS = 80;
    private static final int FRAME = 400;
    private static final int SHIFT = 160;
    private static final int FFT = 512;
    private static final double[][] MEL_FILTERS = melFilters();
    private static final double[] WINDOW = hammingWindow();

    private WeSpeakerFeatures() {}

    static float[][] extract(short[] pcm) {
        if (pcm.length < FRAME) throw new IllegalArgumentException("Short utterance");
        float[][] features = new float[1 + (pcm.length - FRAME) / SHIFT][BINS];
        double[] real = new double[FFT], imag = new double[FFT], power = new double[FFT / 2];
        double[] mean = new double[BINS];
        try {
            for (int t = 0; t < features.length; t++) {
                int offset = t * SHIFT;
                double dc = 0;
                for (int i = 0; i < FRAME; i++) dc += pcm[offset + i];
                dc /= FRAME;
                double previous = pcm[offset] - dc;
                Arrays.fill(real, 0);
                Arrays.fill(imag, 0);
                for (int i = 0; i < FRAME; i++) {
                    double sample = pcm[offset + i] - dc;
                    int index = Integer.reverse(i) >>> (Integer.SIZE - 9);
                    real[index] = (sample - 0.97 * previous) * WINDOW[i];
                    previous = sample;
                }
                transform(real, imag);
                for (int i = 0; i < power.length; i++) power[i] = real[i] * real[i] + imag[i] * imag[i];
                for (int bin = 0; bin < BINS; bin++) {
                    double energy = 0;
                    for (int i = 0; i < power.length; i++) energy += power[i] * MEL_FILTERS[bin][i];
                    float value = (float) Math.log(Math.max(Math.ulp(1f), energy));
                    features[t][bin] = value;
                    mean[bin] += value;
                }
            }
            for (float[] frame : features) {
                for (int bin = 0; bin < BINS; bin++) frame[bin] -= mean[bin] / features.length;
            }
            return features;
        } finally {
            Arrays.fill(real, 0);
            Arrays.fill(imag, 0);
            Arrays.fill(power, 0);
            Arrays.fill(mean, 0);
        }
    }

    private static void transform(double[] real, double[] imag) {
        for (int width = 2; width <= FFT; width *= 2) {
            int half = width / 2;
            for (int j = 0; j < half; j++) {
                double phase = -2 * Math.PI * j / width;
                double cos = Math.cos(phase), sin = Math.sin(phase);
                for (int i = j; i < FFT; i += width) {
                    int k = i + half;
                    double x = cos * real[k] - sin * imag[k];
                    double y = sin * real[k] + cos * imag[k];
                    real[k] = real[i] - x;
                    imag[k] = imag[i] - y;
                    real[i] += x;
                    imag[i] += y;
                }
            }
        }
    }

    private static double[][] melFilters() {
        double[][] filters = new double[BINS][FFT / 2];
        double low = mel(20);
        double gap = (mel(SpeakerGate.SAMPLE_RATE / 2.0) - low) / (BINS + 1);
        for (int bin = 0; bin < BINS; bin++) {
            double center = low + (bin + 1) * gap;
            for (int i = 0; i < FFT / 2; i++) {
                double frequency = i * (double) SpeakerGate.SAMPLE_RATE / FFT;
                filters[bin][i] = Math.max(0, 1 - Math.abs(mel(frequency) - center) / gap);
            }
        }
        return filters;
    }

    private static double mel(double hz) {
        return 1127 * Math.log1p(hz / 700);
    }

    private static double[] hammingWindow() {
        double[] window = new double[FRAME];
        for (int i = 0; i < FRAME; i++) window[i] = 0.54 - 0.46 * Math.cos(2 * Math.PI * i / (FRAME - 1));
        return window;
    }
}
