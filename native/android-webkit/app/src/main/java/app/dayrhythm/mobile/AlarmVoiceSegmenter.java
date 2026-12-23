package app.dayrhythm.mobile;

import java.util.ArrayDeque;
import java.util.Arrays;

/**
 * Cuts 16 kHz microphone frames into single utterances by energy. Each one keeps 200 ms of lead-in,
 * because «تم» starts softly and is under half a second. Not thread safe; one per listening session.
 */
final class AlarmVoiceSegmenter {
    private static final int BLOCK = 160;              // 10 ms
    private static final int LEAD_BLOCKS = 20;         // 200 ms kept before the onset
    private static final int ONSET_BLOCKS = 3;         // 30 ms of sound opens an utterance
    private static final int HANGOVER_BLOCKS = 30;     // 300 ms of quiet closes it
    private static final int MIN_VOICED_BLOCKS = 15;   // shorter than 150 ms is a click
    private static final int MAX_BLOCKS = 250;         // 2.5 s including lead-in and tail
    private static final double MIN_RMS = 250;
    private static final double ABOVE_FLOOR = 3.0;     // about +10 dB

    private final short[] block = new short[BLOCK];
    private final short[] utterance = new short[MAX_BLOCKS * BLOCK];
    private final short[][] lead = new short[LEAD_BLOCKS + ONSET_BLOCKS][BLOCK];
    private final ArrayDeque<short[]> ready = new ArrayDeque<>();
    private int filled, leadNext, leadCount, onset, blocks, voiced, quiet;
    private boolean open, draining;
    private double floor = MIN_RMS / ABOVE_FLOOR;

    /** Adds the first n samples of frame. Returns a finished utterance, or null while there is none. */
    short[] push(short[] frame, int n) {
        int length = frame == null ? 0 : Math.min(n, frame.length);
        for (int i = 0; i < length; ) {
            int copy = Math.min(BLOCK - filled, length - i);
            System.arraycopy(frame, i, block, filled, copy);
            filled += copy;
            i += copy;
            if (filled == BLOCK) {
                consume();
                filled = 0;
            }
        }
        return ready.poll();
    }

    /** True only inside a possible word. An overlong sound (ring, TV) stops counting after 2.5 s. */
    boolean speaking() {
        return open;
    }

    private void consume() {
        double rms = VoiceFeatures.rms(block, 0, BLOCK);
        boolean loud = rms > Math.max(MIN_RMS, floor * ABOVE_FLOOR);
        if (draining) {
            // An overlong sound (ring, TV, steady noise): learn its level and wait for a real pause.
            floor += (rms - floor) * 0.02;
            quiet = loud ? 0 : quiet + 1;
            if (quiet >= HANGOVER_BLOCKS) reset();
        } else if (open) {
            System.arraycopy(block, 0, utterance, blocks * BLOCK, BLOCK);
            blocks++;
            if (loud) voiced++;
            quiet = loud ? 0 : quiet + 1;
            if (quiet >= HANGOVER_BLOCKS) {
                if (voiced >= MIN_VOICED_BLOCKS) ready.add(Arrays.copyOf(utterance, blocks * BLOCK));
                reset();
            } else if (blocks == MAX_BLOCKS) {
                reset();
                draining = true;
            }
        } else {
            if (!loud) floor += (rms - floor) * (rms < floor ? 0.5 : 0.05);
            System.arraycopy(block, 0, lead[leadNext], 0, BLOCK);
            leadNext = (leadNext + 1) % lead.length;
            leadCount = Math.min(lead.length, leadCount + 1);
            onset = loud ? onset + 1 : 0;
            if (onset == ONSET_BLOCKS) openUtterance();
        }
    }

    private void openUtterance() {
        int start = (leadNext - leadCount + lead.length) % lead.length;
        for (int i = 0; i < leadCount; i++) {
            System.arraycopy(lead[(start + i) % lead.length], 0, utterance, i * BLOCK, BLOCK);
        }
        blocks = leadCount;
        voiced = ONSET_BLOCKS;
        quiet = 0;
        open = true;
    }

    private void reset() {
        open = false;
        draining = false;
        blocks = voiced = quiet = onset = leadCount = leadNext = 0;
        Arrays.fill(utterance, (short) 0);
        for (short[] kept : lead) Arrays.fill(kept, (short) 0);
    }
}
