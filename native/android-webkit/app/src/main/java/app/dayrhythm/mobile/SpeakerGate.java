package app.dayrhythm.mobile;

import java.util.Arrays;

final class SpeakerGate {
    static final int DIMENSIONS = 256;
    static final int SAMPLE_RATE = 16_000;
    enum Decision { ACCEPT, REPROMPT, IGNORE }

    private SpeakerGate() {}

    static Decision decide(float[] owner, float[] speaker, int speechSamples) {
        if (speechSamples <= 0 || !hasDimensions(owner) || !hasDimensions(speaker)) {
            return Decision.IGNORE;
        }
        double dot = 0, a = 0, b = 0;
        for (int i = 0; i < DIMENSIONS; i++) {
            double x = owner[i], y = speaker[i];
            dot += x * y;
            a += x * x;
            b += y * y;
        }
        double cosine = dot / Math.sqrt(a * b);
        double threshold = speechSamples < SAMPLE_RATE ? 0.68 : 0.58;
        if (!Double.isFinite(cosine)) return Decision.IGNORE;
        if (cosine >= threshold) return Decision.ACCEPT;
        return cosine >= 0.50 ? Decision.REPROMPT : Decision.IGNORE;
    }

    static boolean normalize(float[] embedding) {
        if (!hasDimensions(embedding)) return false;
        double energy = 0;
        for (double value : embedding) energy += value * value;
        if (!Double.isFinite(energy) || energy == 0) return false;
        double length = Math.sqrt(energy);
        for (int i = 0; i < DIMENSIONS; i++) embedding[i] /= length;
        return true;
    }

    static void wipe(float[] embedding) {
        if (embedding != null) Arrays.fill(embedding, 0);
    }

    private static boolean hasDimensions(float[] embedding) {
        return embedding != null && embedding.length == DIMENSIONS;
    }
}
