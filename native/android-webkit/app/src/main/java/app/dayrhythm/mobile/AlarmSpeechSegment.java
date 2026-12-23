package app.dayrhythm.mobile;

import java.util.Arrays;

final class AlarmSpeechSegment {
    private static final int WINDOW = AlarmVoiceModels.Vad.WINDOW;
    private static final int MIN_SPEECH_WINDOWS = 4;
    private static final int END_SILENCE_WINDOWS = 7;
    private static final int MAX_WINDOWS = 125;
    private final short[] buffer = new short[MAX_WINDOWS * WINDOW];
    private int windows, leadingSpeech, silence;
    private boolean overflow;

    short[] push(short[] pcm, float probability) {
        if (!Float.isFinite(probability)) throw new IllegalArgumentException("Invalid VAD probability");
        boolean speech = probability >= (leadingSpeech >= MIN_SPEECH_WINDOWS ? 0.35f : 0.50f);
        if (speech) {
            silence = 0;
            if (leadingSpeech < MIN_SPEECH_WINDOWS) leadingSpeech++;
        } else if (leadingSpeech < MIN_SPEECH_WINDOWS) {
            reset();
            return null;
        } else if (++silence == END_SILENCE_WINDOWS) {
            short[] result = overflow ? null : Arrays.copyOf(buffer, (windows - silence + 1) * WINDOW);
            reset();
            return result;
        }

        if (windows < MAX_WINDOWS) {
            System.arraycopy(pcm, 0, buffer, windows * WINDOW, WINDOW);
            windows++;
        } else {
            overflow = true;
        }
        return null;
    }

    void reset() {
        Arrays.fill(buffer, 0, windows * WINDOW, (short) 0);
        windows = leadingSpeech = silence = 0;
        overflow = false;
    }
}
