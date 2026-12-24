package app.dayrhythm.mobile;

import java.util.Arrays;

/**
 * Distance between two recordings of a word, by dynamic time warping. Only enrollment uses it, to refuse a repeat
 * that is not the same word. Alarms take their words from AlarmSpeech.
 */
final class VoiceTemplateMatcher {
    /** A recording this much longer or shorter is not the same word. */
    private static final double MAX_LENGTH_RATIO = 1.8;

    private VoiceTemplateMatcher() {}

    /**
     * Symmetric DTW, divided by the two lengths so long and short words compare fairly.
     * Infinite when the lengths are too far apart.
     */
    static double distance(float[][] a, float[][] b) {
        if (a == null || b == null || a.length == 0 || b.length == 0) return Double.POSITIVE_INFINITY;
        int n = a.length, m = b.length;
        if (Math.max(n, m) > MAX_LENGTH_RATIO * Math.min(n, m)) return Double.POSITIVE_INFINITY;
        // The band is at least the length difference, so the end corner stays reachable.
        int band = Math.abs(n - m) + Math.max(n, m) / 5 + 1;
        double[] previous = new double[m + 1], row = new double[m + 1];
        Arrays.fill(previous, Double.POSITIVE_INFINITY);
        previous[0] = 0;
        for (int i = 1; i <= n; i++) {
            Arrays.fill(row, Double.POSITIVE_INFINITY);
            for (int j = Math.max(1, i - band); j <= Math.min(m, i + band); j++) {
                double d = euclidean(a[i - 1], b[j - 1]);
                row[j] = Math.min(previous[j - 1] + 2 * d, Math.min(previous[j] + d, row[j - 1] + d));
            }
            double[] swap = previous;
            previous = row;
            row = swap;
        }
        return previous[m] / (n + m);
    }

    private static double euclidean(float[] a, float[] b) {
        double sum = 0;
        for (int i = 0; i < a.length; i++) {
            double d = a[i] - b[i];
            sum += d * d;
        }
        return Math.sqrt(sum);
    }
}
