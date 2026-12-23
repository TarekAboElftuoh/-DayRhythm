package app.dayrhythm.mobile;

import android.content.Context;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.Process;

import java.io.File;
import java.util.function.Consumer;
import java.util.function.IntConsumer;

/** The only place that names a voice engine. Anything missing or broken here means buttons only. */
final class AlarmVoiceEngines {
    enum ModelState { UNSUPPORTED, MISSING, DOWNLOADING, READY, ERROR }

    private static VoiceModelStore store;

    private AlarmVoiceEngines() {}

    /** The voice library is packaged for arm64 only. */
    private static boolean supported() {
        return Process.is64Bit() && Build.SUPPORTED_ABIS.length > 0 && "arm64-v8a".equals(Build.SUPPORTED_ABIS[0]);
    }

    private static synchronized VoiceModelStore store(Context context) {
        if (store == null) store = new VoiceModelStore(context.getNoBackupFilesDir());
        return store;
    }

    /** Safe on the UI thread. */
    static ModelState modelState(Context context) {
        return supported() ? store(context).state() : ModelState.UNSUPPORTED;
    }

    /**
     * One-time model download, started only by the user's enroll tap. Progress is 0..100. Both
     * callbacks run on the main thread, done exactly once. A second call joins a running download.
     */
    static void downloadModel(Context context, IntConsumer progress, Consumer<ModelState> done) {
        Handler main = new Handler(Looper.getMainLooper());
        if (!supported()) {
            main.post(() -> done.accept(ModelState.UNSUPPORTED));
            return;
        }
        store(context).download(task -> new Thread(task, "DRVoiceModel").start(),
                percent -> main.post(() -> progress.accept(percent)),
                state -> main.post(() -> done.accept(state)));
    }

    /** Null means buttons only. Hashes and loads 28 MB, so never call it on the main thread. */
    static AlarmVoiceEngine openOrNull(Context context) {
        if (!supported()) return null;
        try {
            File model = store(context).verifiedFile();
            return model == null ? null : SherpaVoiceEngine.open(model);
        } catch (Exception | LinkageError broken) {
            // Exception, not RuntimeException: the native loader throws checked ones without declaring them.
            return null;
        }
    }

    /** A fresh one-shot microphone. It opens nothing until start(). */
    static AlarmMicSource newMic() {
        return new AlarmMicCapture();
    }
}
