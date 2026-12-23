package app.dayrhythm.mobile;

import android.content.Context;

import java.util.function.Consumer;
import java.util.function.IntConsumer;

/** The only place that names a voice engine. No engine is bundled yet, so every alert stays buttons-only. */
final class AlarmVoiceEngines {
    enum ModelState { UNSUPPORTED, MISSING, DOWNLOADING, READY, ERROR }

    private static final AlarmMicSource CLOSED_MIC = new AlarmMicSource() {
        @Override public boolean start() { return false; }
        @Override public int read(short[] out) { return -1; }
        @Override public boolean silenced() { return false; }
        @Override public void close() {}
    };

    private AlarmVoiceEngines() {}

    static ModelState modelState(Context context) {
        return ModelState.UNSUPPORTED;
    }

    /** One-time model download, started only by the user's enroll tap. Progress is 0..100. */
    static void downloadModel(Context context, IntConsumer progress, Consumer<ModelState> done) {
        done.accept(ModelState.UNSUPPORTED);
    }

    /** Null means buttons only. */
    static AlarmVoiceEngine openOrNull(Context context) {
        return null;
    }

    static AlarmMicSource newMic() {
        return CLOSED_MIC;
    }
}
