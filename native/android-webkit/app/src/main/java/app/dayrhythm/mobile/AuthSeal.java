package app.dayrhythm.mobile;

import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;

import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Base64;
import java.util.concurrent.Callable;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Stores the cloud auth JSON with its two tokens sealed by an Android Keystore AES-GCM key. The rest
 * (uid, project ids) stays readable, so an account switch is still noticed if the key is ever lost.
 */
final class AuthSeal {
    private static final String KEY_AUTH = "auth_json";
    private static final String SEALED = "sealed";
    private static final String ALIAS = "dayrhythm_cloud_auth";
    private static final String[] TOKENS = {"refreshToken", "idToken"};

    /** Replaced by JVM tests, which have no AndroidKeyStore. */
    static Callable<SecretKey> keys = AuthSeal::keystoreKey;

    private AuthSeal() {
    }

    /** The auth with its tokens in clear, or without them when they cannot be decrypted. */
    static JSONObject read(SharedPreferences prefs) throws Exception {
        String raw = prefs.getString(KEY_AUTH, null);
        if (raw == null) return null;
        JSONObject o = new JSONObject(raw);
        if (o.has(TOKENS[0]) || o.has(TOKENS[1])) {
            write(prefs, o); // One-time upgrade of a plaintext entry; kept as it was if sealing fails.
            return o;
        }
        String sealed = (String) o.remove(SEALED);
        if (sealed == null) return o;
        try {
            JSONObject secrets = new JSONObject(open(sealed));
            for (String name : TOKENS) {
                if (secrets.has(name)) o.put(name, secrets.getString(name));
            }
        } catch (Exception ignored) {
            // Lost or damaged key: the page hands the tokens over again on its next start.
        }
        return o;
    }

    /** False, with nothing written, when the tokens could not be sealed. */
    static boolean write(SharedPreferences prefs, JSONObject auth) {
        try {
            JSONObject o = new JSONObject(auth.toString());
            JSONObject secrets = new JSONObject();
            for (String name : TOKENS) {
                if (o.has(name)) secrets.put(name, o.remove(name));
            }
            if (secrets.length() > 0) o.put(SEALED, seal(secrets.toString()));
            prefs.edit().putString(KEY_AUTH, o.toString()).apply();
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    static void clear(SharedPreferences prefs) {
        prefs.edit().remove(KEY_AUTH).apply();
    }

    static String seal(String plain) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, keys.call()); // The provider picks a fresh IV.
        byte[] data = cipher.doFinal(plain.getBytes(StandardCharsets.UTF_8));
        Base64.Encoder base64 = Base64.getEncoder();
        return base64.encodeToString(cipher.getIV()) + ":" + base64.encodeToString(data);
    }

    static String open(String sealed) throws Exception {
        String[] parts = sealed.split(":", 2);
        Base64.Decoder base64 = Base64.getDecoder();
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, keys.call(), new GCMParameterSpec(128, base64.decode(parts[0])));
        return new String(cipher.doFinal(base64.decode(parts[1])), StandardCharsets.UTF_8);
    }

    /** No user authentication: the background service reads the token while the phone is locked. */
    private static synchronized SecretKey keystoreKey() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        SecretKey key = (SecretKey) store.getKey(ALIAS, null);
        if (key != null) return key;
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build());
        return generator.generateKey();
    }
}
