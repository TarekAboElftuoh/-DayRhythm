package app.dayrhythm.mobile;

import android.os.Build;

final class NativeLlm {
    static final int STOP = 0;
    static final int LENGTH = 1;
    static final int ABORT = 2;
    static final int CONTEXT_FULL = 3;

    private static final boolean LOADED = loadLibrary();

    private NativeLlm() {}

    private static boolean loadLibrary() {
        if (Build.VERSION.SDK_INT < 28 || !LocalAiWorker.isArm64()) return false;
        try {
            System.loadLibrary("dayrhythm_llm");
            return true;
        } catch (LinkageError | SecurityException ignored) {
            return false;
        }
    }

    static boolean isLoaded() { return LOADED; }

    static native long createCancellation();
    static native void cancel(long cancellation);
    static native void destroyCancellation(long cancellation);
    static native long load(String path, long cancellation);
    static native void unload(long model);
    static native int generate(long model, long cancellation, byte[] prompt, byte[] options,
                               int contextSize, int maxTokens, Stream stream);

    interface Stream {
        void onBytes(byte[] utf8, boolean last);
        int threads();
    }
}
