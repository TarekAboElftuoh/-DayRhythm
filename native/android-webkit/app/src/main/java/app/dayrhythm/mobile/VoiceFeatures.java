package app.dayrhythm.mobile;

import java.util.Arrays;

/**
 * MFCC + delta frames of one short 16 kHz utterance, silence trimmed and scaled to mean 0, variance 1, for
 * template matching. Enrollment and alarms share it. Any change here needs a new SherpaVoiceEngine.MODEL_ID.
 */
final class VoiceFeatures {
    static final int SAMPLE_RATE = 16_000;
    private static final int CEPSTRA = 12;
    /** 12 cepstra, then the slope of each one. */
    static final int COEFFICIENTS = 2 * CEPSTRA;
    private static final int BINS = 40, FRAME = 400, SHIFT = 160, FFT = 512;
    /** Below this many voiced frames there is no word to compare (about 165 ms). */
    private static final int MIN_FRAMES = 15;
    /** Below the segmenter's gate, so a word that opened a clip is never dropped here for being soft. */
    private static final double MIN_PEAK_RMS = 80;
    private static final int DELTA_SPAN = 2;
    /** Smallest spread a feature is divided by, so one that barely moves does not become pure noise. */
    private static final double MIN_CEPSTRUM_STD = 0.5, MIN_DELTA_STD = 0.1;
    /** Frames this far under the loudest one (-30 dB) are lead-in or tail. */
    private static final double TRIM_RATIO = 0.032;
    /** So are frames within about 10 dB of the room's own noise, but never above -18 dB of the peak. */
    private static final double ABOVE_NOISE = 3.0, MAX_TRIM_RATIO = 0.125;
    private static final double[][] MEL = melFilters();
    private static final double[] WINDOW = window();

    private VoiceFeatures() {}

    /** Null when the clip is too short or too quiet to use. */
    static float[][] extract(short[] pcm) {
        if (pcm == null || pcm.length < FRAME) return null;
        int frames = 1 + (pcm.length - FRAME) / SHIFT;
        double[] rms = new double[frames];
        double peak = 0;
        for (int t = 0; t < frames; t++) {
            rms[t] = rms(pcm, t * SHIFT, FRAME);
            peak = Math.max(peak, rms[t]);
        }
        if (peak < MIN_PEAK_RMS) return null;
        double[] sorted = rms.clone();
        Arrays.sort(sorted);
        double room = sorted[frames / 10];
        double edge = Math.max(peak * TRIM_RATIO, Math.min(room * ABOVE_NOISE, peak * MAX_TRIM_RATIO));
        int first = 0, last = frames - 1;
        while (first < frames && rms[first] < edge) first++;
        while (last > first && rms[last] < edge) last--;
        int count = last - first + 1;
        if (count < MIN_FRAMES) return null;

        float[][] out = new float[count][COEFFICIENTS];
        double[] real = new double[FFT], imag = new double[FFT], logMel = new double[BINS];
        for (int t = 0; t < count; t++) {
            spectrum(pcm, (first + t) * SHIFT, real, imag);
            for (int bin = 0; bin < BINS; bin++) {
                double energy = 0;
                for (int i = 0; i < FFT / 2; i++) energy += (real[i] * real[i] + imag[i] * imag[i]) * MEL[bin][i];
                logMel[bin] = Math.log(Math.max(1.0, energy));
            }
            // DCT-II without c0, so overall loudness does not count.
            for (int c = 0; c < CEPSTRA; c++) {
                double sum = 0;
                for (int bin = 0; bin < BINS; bin++) sum += logMel[bin] * Math.cos(Math.PI * (c + 1) * (bin + 0.5) / BINS);
                out[t][c] = (float) (sum * Math.sqrt(2.0 / BINS));
            }
        }
        addDeltas(out);
        normalize(out);
        Arrays.fill(real, 0);
        Arrays.fill(imag, 0);
        Arrays.fill(logMel, 0);
        return out;
    }

    /** Regression slope over two frames each side; the edges repeat the first and last frame. */
    private static void addDeltas(float[][] frames) {
        int last = frames.length - 1;
        for (int t = 0; t <= last; t++) {
            for (int c = 0; c < CEPSTRA; c++) {
                double slope = 0;
                for (int k = 1; k <= DELTA_SPAN; k++) {
                    slope += k * (frames[Math.min(last, t + k)][c] - frames[Math.max(0, t - k)][c]);
                }
                frames[t][CEPSTRA + c] = (float) (slope / 10); // 2 * (1 + 4)
            }
        }
    }

    /** Per-utterance CMVN: a fixed microphone tone or noise level shifts and squeezes features, and this undoes it. */
    private static void normalize(float[][] frames) {
        for (int c = 0; c < COEFFICIENTS; c++) {
            double sum = 0, squares = 0;
            for (float[] frame : frames) sum += frame[c];
            double mean = sum / frames.length;
            for (float[] frame : frames) squares += (frame[c] - mean) * (frame[c] - mean);
            double std = Math.max(Math.sqrt(squares / frames.length), c < CEPSTRA ? MIN_CEPSTRUM_STD : MIN_DELTA_STD);
            for (float[] frame : frames) frame[c] = (float) ((frame[c] - mean) / std);
        }
    }

    /** DC-free RMS of length samples from offset. */
    static double rms(short[] pcm, int offset, int length) {
        double sum = 0, squares = 0;
        for (int i = offset; i < offset + length; i++) {
            sum += pcm[i];
            squares += (double) pcm[i] * pcm[i];
        }
        double mean = sum / length;
        return Math.sqrt(Math.max(0, squares / length - mean * mean));
    }

    /** Pre-emphasised, windowed FFT of one frame, left in real and imag. */
    private static void spectrum(short[] pcm, int offset, double[] real, double[] imag) {
        Arrays.fill(real, 0);
        Arrays.fill(imag, 0);
        double previous = pcm[offset];
        for (int i = 0; i < FRAME; i++) {
            double sample = pcm[offset + i];
            real[Integer.reverse(i) >>> (Integer.SIZE - 9)] = (sample - 0.97 * previous) * WINDOW[i];
            previous = sample;
        }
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
        double low = mel(60);
        double gap = (mel(SAMPLE_RATE / 2.0) - low) / (BINS + 1);
        for (int bin = 0; bin < BINS; bin++) {
            double center = low + (bin + 1) * gap;
            for (int i = 0; i < FFT / 2; i++) {
                double frequency = i * (double) SAMPLE_RATE / FFT;
                filters[bin][i] = Math.max(0, 1 - Math.abs(mel(frequency) - center) / gap);
            }
        }
        return filters;
    }

    private static double mel(double hz) {
        return 1127 * Math.log1p(hz / 700);
    }

    private static double[] window() {
        double[] window = new double[FRAME];
        for (int i = 0; i < FRAME; i++) window[i] = 0.54 - 0.46 * Math.cos(2 * Math.PI * i / (FRAME - 1));
        return window;
    }
}
