package app.dayrhythm.mobile;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;

import java.io.DataInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.function.Supplier;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Stores only AlarmVoiceEngine.enroll's opaque result (speaker + five templates per command).
 * Bind once at enrollment start. Call on a worker thread. Caller owns and wipes input/output buffers.
 */
final class VoiceprintStore {
    enum Status { EMPTY, ENROLLED, NEEDS_REENROLL }

    interface Keys {
        SecretKey get(String alias, boolean create) throws Exception;
        void delete(String alias) throws Exception;
    }

    private static final class AndroidKeys implements Keys {
        private KeyStore open() throws Exception {
            KeyStore store = KeyStore.getInstance("AndroidKeyStore");
            store.load(null);
            return store;
        }

        public SecretKey get(String alias, boolean create) throws Exception {
            KeyStore store = open();
            if (store.containsAlias(alias)) return (SecretKey) store.getKey(alias, null);
            if (!create) return null;
            KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
            generator.init(new KeyGenParameterSpec.Builder(alias,
                    KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .setKeySize(256).build());
            return generator.generateKey();
        }

        public void delete(String alias) throws Exception {
            KeyStore store = open();
            if (store.containsAlias(alias)) store.deleteEntry(alias);
        }
    }

    private static final Object LOCK = new Object();
    private static final String PREFIX = "dayrhythm.voiceprint.";
    private static final int MAX_BYTES = 4 * 1024 * 1024;
    private static final int IV_BYTES = 12;
    private static final int TAG_BYTES = 16;
    private static final int VERSION = 2;
    private final Supplier<String> currentUid;
    private final String uid;
    private final Keys keys;
    private final String alias;
    private final File file;
    private final File pending;

    VoiceprintStore(Context context) {
        this(context.getNoBackupFilesDir(), () -> CloudSignalClient.getSavedUid(context), new AndroidKeys());
    }

    VoiceprintStore(File directory, Supplier<String> currentUid, Keys keys) {
        this.currentUid = currentUid;
        this.keys = keys;
        uid = directory == null ? "" : readUid();
        alias = accountAlias(uid);
        file = new File(directory, alias + ".bin");
        pending = new File(directory, alias + ".tmp");
    }

    private static String accountAlias(String uid) {
        if (uid == null || uid.trim().isEmpty()) return "";
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(uid.getBytes(StandardCharsets.UTF_8));
            StringBuilder name = new StringBuilder(PREFIX + "v2.");
            for (byte b : hash) name.append(Integer.toHexString(256 + (b & 255)).substring(1));
            return name.toString();
        } catch (Exception unavailable) {
            return "";
        }
    }

    private String readUid() {
        try {
            return currentUid.get();
        } catch (RuntimeException unavailable) {
            return "";
        }
    }

    private boolean current() {
        return !alias.isEmpty() && uid.equals(readUid());
    }

    private void bind(Cipher cipher, String modelId) {
        cipher.updateAAD((alias + ":" + modelId).getBytes(StandardCharsets.UTF_8));
    }

    boolean save(String modelId, byte[] voiceprint) {
        synchronized (LOCK) {
            if (voiceprint == null || voiceprint.length == 0 || voiceprint.length > MAX_BYTES
                    || modelId == null || modelId.trim().isEmpty()) return false;
            try {
                if (!current()) return false;
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.ENCRYPT_MODE, keys.get(alias, true));
                bind(cipher, modelId);
                byte[] encrypted = cipher.doFinal(voiceprint);
                byte[] iv = cipher.getIV();
                if (iv.length != IV_BYTES || encrypted.length != voiceprint.length + TAG_BYTES) return false;
                try (FileOutputStream out = new FileOutputStream(pending)) {
                    out.write(VERSION);
                    out.write(iv);
                    out.write(encrypted);
                    out.getFD().sync();
                }
                if (!current()) return false;
                Files.move(pending.toPath(), file.toPath(), StandardCopyOption.ATOMIC_MOVE,
                        StandardCopyOption.REPLACE_EXISTING);
                return true;
            } catch (Exception ignored) {
                return false;
            } finally {
                if (!alias.isEmpty()) remove(pending);
            }
        }
    }

    byte[] load(String modelId) {
        synchronized (LOCK) {
            try {
                if (!current() || modelId == null || modelId.trim().isEmpty()) return null;
                long size = file.length() - 1 - IV_BYTES;
                if (size <= TAG_BYTES || size > MAX_BYTES + TAG_BYTES) return null;
                byte[] iv = new byte[IV_BYTES];
                byte[] encrypted = new byte[(int) size];
                try (DataInputStream in = new DataInputStream(new FileInputStream(file))) {
                    if (in.readUnsignedByte() != VERSION) return null;
                    in.readFully(iv);
                    in.readFully(encrypted);
                    if (in.read() != -1) return null;
                }
                SecretKey key = keys.get(alias, false);
                if (key == null) return null;
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, iv));
                bind(cipher, modelId);
                byte[] result = cipher.doFinal(encrypted);
                if (current()) return result;
                Arrays.fill(result, (byte) 0);
            } catch (Exception ignored) {
                // Missing key, model change or failed authentication disables voice.
            }
            return null;
        }
    }

    Status status(String modelId) {
        synchronized (LOCK) {
            if (!current() || !file.exists()) return Status.EMPTY;
            byte[] data = load(modelId);
            if (data == null) return Status.NEEDS_REENROLL;
            Arrays.fill(data, (byte) 0);
            return Status.ENROLLED;
        }
    }

    private static boolean remove(File target) {
        try {
            Files.deleteIfExists(target.toPath());
            return true;
        } catch (IOException | RuntimeException ignored) {
            return false;
        }
    }

    static boolean purge(Context context) {
        return purge(context.getNoBackupFilesDir(), new AndroidKeys());
    }

    /** Account left this phone: every enrollment goes, whoever owns it. A lost key alone already makes a file unreadable. */
    static boolean purge(File directory, Keys keys) {
        synchronized (LOCK) {
            File[] files = directory.listFiles((dir, name) -> name.startsWith(PREFIX));
            if (files == null) return false;
            boolean clean = true;
            for (File target : files) {
                clean &= remove(target);
                try {
                    keys.delete(target.getName().substring(0, target.getName().lastIndexOf('.')));
                } catch (Exception ignored) {
                    clean = false;
                }
            }
            return clean;
        }
    }

    boolean delete() {
        synchronized (LOCK) {
            if (!current()) return false;
            boolean removed = remove(file) & remove(pending);
            try {
                keys.delete(alias);
                return removed;
            } catch (Exception ignored) {
                return false;
            }
        }
    }
}
