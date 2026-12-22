package app.dayrhythm.mobile;

import android.os.Build;
import android.os.Process;

import java.util.concurrent.ScheduledThreadPoolExecutor;

final class LocalAiWorker {
    private LocalAiWorker() {}

    static boolean isArm64() {
        return Process.is64Bit() && Build.SUPPORTED_64_BIT_ABIS.length > 0
                && "arm64-v8a".equals(Build.SUPPORTED_64_BIT_ABIS[0]);
    }

    static ScheduledThreadPoolExecutor create(String name) {
        ScheduledThreadPoolExecutor worker = new ScheduledThreadPoolExecutor(1, work ->
                new Thread(() -> {
                    Process.setThreadPriority(Process.THREAD_PRIORITY_BACKGROUND);
                    work.run();
                }, name));
        worker.setRemoveOnCancelPolicy(true);
        return worker;
    }
}
