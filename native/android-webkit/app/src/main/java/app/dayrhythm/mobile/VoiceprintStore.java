package app.dayrhythm.mobile;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.util.Arrays;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

final class VoiceprintStore {
    private static final String KEY_ALIAS = "dayrhythm.voiceprint.v1";
    private static final int VERSION = 1;
    private static final int NONCE_BYTES = 12;
    private static final int DIGEST_BYTES = 32;
    private static final int BODY_BYTES = DIGEST_BYTES + SpeakerGate.DIMENSIONS * Float.BYTES;
    private static final int FILE_BYTES = 1 + NONCE_BYTES + BODY_BYTES + 16;

    private VoiceprintStore() {}

    static synchronized float[] load(Context context, String uid) {
        if (uid.isEmpty()) return null;
        byte[] body = null;
        try {
            byte[] digest = digest(uid);
            AtomicFile file = file(context, digest);
            try (java.io.FileInputStream stream = file.openRead()) {
                if (stream.getChannel().size() != FILE_BYTES) return null;
            }
            ByteBuffer envelope = ByteBuffer.wrap(file.readFully());
            if (envelope.remaining() != FILE_BYTES || envelope.get() != VERSION) return null;
            byte[] nonce = new byte[NONCE_BYTES], encrypted = new byte[BODY_BYTES + 16];
            envelope.get(nonce).get(encrypted);
            SecretKey key = key(false);
            if (key == null) return null;
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, nonce));
            cipher.updateAAD(digest);
            body = cipher.doFinal(encrypted);
            ByteBuffer data = ByteBuffer.wrap(body);
            byte[] boundUid = new byte[DIGEST_BYTES];
            data.get(boundUid);
            if (!MessageDigest.isEqual(digest, boundUid)) return null;
            float[] result = new float[SpeakerGate.DIMENSIONS];
            data.asFloatBuffer().get(result);
            if (SpeakerGate.normalize(result)) return result;
            SpeakerGate.wipe(result);
        } catch (IOException | GeneralSecurityException | RuntimeException ignored) {
            // Missing, corrupted, and inaccessible voiceprints all disable voice actions.
        } finally {
            if (body != null) Arrays.fill(body, (byte) 0);
        }
        return null;
    }

    /** Stores the final native enrollment centroid for the current account. */
    static synchronized boolean save(Context context, String uid, float[] centroid) {
        if (uid.isEmpty() || centroid == null || !uid.equals(AiAccount.getUid(context))) return false;
        float[] normalized = centroid.clone();
        byte[] body = new byte[BODY_BYTES];
        try {
            if (!SpeakerGate.normalize(normalized)) return false;
            byte[] digest = digest(uid);
            ByteBuffer.wrap(body).put(digest).asFloatBuffer().put(normalized);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key(true));
            cipher.updateAAD(digest);
            byte[] encrypted = cipher.doFinal(body);
            byte[] nonce = cipher.getIV();
            if (nonce.length != NONCE_BYTES) return false;
            AtomicFile file = file(context, digest);
            FileOutputStream stream = file.startWrite();
            try {
                stream.write(VERSION);
                stream.write(nonce);
                stream.write(encrypted);
                file.finishWrite(stream);
                return true;
            } catch (IOException | RuntimeException e) {
                file.failWrite(stream);
                throw e;
            }
        } catch (IOException | GeneralSecurityException | RuntimeException ignored) {
            return false;
        } finally {
            Arrays.fill(body, (byte) 0);
            SpeakerGate.wipe(normalized);
        }
    }

    static synchronized boolean clear(Context context, String uid) {
        if (uid.isEmpty()) return false;
        try {
            AtomicFile file = file(context, digest(uid));
            file.delete();
            File base = file.getBaseFile();
            return !base.exists() && !new File(base + ".bak").exists() && !new File(base + ".new").exists();
        } catch (GeneralSecurityException | RuntimeException ignored) {
            return false;
        }
    }

    private static byte[] digest(String uid) throws GeneralSecurityException {
        return MessageDigest.getInstance("SHA-256").digest(uid.getBytes(StandardCharsets.UTF_8));
    }

    private static AtomicFile file(Context context, byte[] digest) {
        char[] hex = new char[digest.length * 2];
        for (int i = 0; i < digest.length; i++) {
            hex[2 * i] = Character.forDigit((digest[i] & 0xff) >>> 4, 16);
            hex[2 * i + 1] = Character.forDigit(digest[i] & 15, 16);
        }
        return new AtomicFile(new File(new File(context.getNoBackupFilesDir(), "ai-voiceprints"),
                new String(hex) + ".enc"));
    }

    private static SecretKey key(boolean create) throws IOException, GeneralSecurityException {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        SecretKey existing = (SecretKey) store.getKey(KEY_ALIAS, null);
        if (existing != null || !create) return existing;
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return generator.generateKey();
    }
}
