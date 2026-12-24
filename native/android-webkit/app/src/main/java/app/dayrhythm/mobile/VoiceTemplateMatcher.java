package app.dayrhythm.mobile;

import java.util.Arrays;
import java.util.List;
import java.util.Map;

/**
 * Says which of تم / تأجيل / إلغاء a clip sounds most like, by dynamic time warping against the
 * owner's enrolled templates. It does not decide anything and knows nothing about who is speaking.
 */
final class VoiceTemplateMatcher {
    /** command and runnerUp are similarities in 0..1 of the two closest different commands. */
    record Match(AlarmVoiceEngine.Command best, float command, float runnerUp) {}

    /** A command is judged by its closest templates, so one odd recording cannot win alone. */
    private static final int NEAREST = 2;
    /** A template this much longer or shorter than the clip is not the same word. */
    private static final double MAX_LENGTH_RATIO = 1.8;
    /**
     * Similarity is 0.5 at MIDPOINT and falls to 0.2 one unit further. Arabic TTS with normalized features: the same
     * word sits at 1.7 to 3.8, other words and another voice at 4 to 5.6. Provisional until tried on real speech.
     */
    private static final double MIDPOINT = 4.5, SPREAD = 0.74;

    private VoiceTemplateMatcher() {}

    /** Null when the clip is unusable or any command lacks enough templates. */
    static Match match(float[][] clip, Map<AlarmVoiceEngine.Command, List<float[][]>> templates) {
        if (clip == null || clip.length == 0 || templates == null) return null;
        AlarmVoiceEngine.Command best = null;
        double bestScore = -1, runnerUp = 0;
        for (AlarmVoiceEngine.Command command : AlarmVoiceEngine.Command.values()) {
            List<float[][]> list = templates.get(command);
            if (list == null || list.size() < NEAREST) return null;
            double[] distances = new double[list.size()];
            for (int i = 0; i < distances.length; i++) distances[i] = distance(clip, list.get(i));
            Arrays.sort(distances);
            double sum = 0;
            for (int i = 0; i < NEAREST; i++) sum += similarity(distances[i]);
            double score = sum / NEAREST;
            if (score > bestScore) {
                runnerUp = Math.max(0, bestScore);
                bestScore = score;
                best = command;
            } else {
                runnerUp = Math.max(runnerUp, score);
            }
        }
        return new Match(best, (float) bestScore, (float) runnerUp);
    }

    /** 0.72 at distance 3.8 and 0.80 at 3.5, the bars in AlarmVoiceDecision. 0 for an infinite distance. */
    static double similarity(double distance) {
        return 1 / (1 + Math.exp((distance - MIDPOINT) / SPREAD));
    }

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
