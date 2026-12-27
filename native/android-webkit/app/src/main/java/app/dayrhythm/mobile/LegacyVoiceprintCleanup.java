package app.dayrhythm.mobile;

import android.content.Context;

import java.io.File;
import java.security.KeyStore;
import java.util.Collections;

/** Removes what the retired voice enrollment left on a phone: encrypted voiceprints, their keys and the model. */
final class LegacyVoiceprintCleanup {
    private static final String PRINT = "dayrhythm.voiceprint.", MODEL = "voice-speaker-";

    /** The Android keystore half, so file cleanup can run in plain JVM tests. */
    interface Keys {
        void deleteAll(String prefix) throws Exception;
    }

    private LegacyVoiceprintCleanup() {}

    static void purgeInBackground(Context context) {
        Context app = context.getApplicationContext();
        new Thread(() -> purge(app), "DRVoiceCleanup").start();
    }

    /** False when something could not be removed. Safe to repeat. */
    static boolean purge(Context context) {
        return purge(context.getNoBackupFilesDir(), LegacyVoiceprintCleanup::deleteKeys);
    }

    static synchronized boolean purge(File directory, Keys keys) {
        File[] files = directory == null ? null
                : directory.listFiles((dir, name) -> name.startsWith(PRINT) || name.startsWith(MODEL));
        boolean clean = files != null;
        if (files != null) for (File file : files) clean &= file.delete() || !file.exists();
        try {
            keys.deleteAll(PRINT);
        } catch (Exception | LinkageError failed) {
            clean = false;
        }
        return clean;
    }

    private static void deleteKeys(String prefix) throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        for (String alias : Collections.list(store.aliases())) {
            if (alias.startsWith(prefix)) store.deleteEntry(alias);
        }
    }
}
