package app.dayrhythm.mobile;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Log;

import org.json.JSONObject;

import okhttp3.FormBody;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;

/**
 * Firebase REST auth for {@link CloudSignalClient}: the web app hands over the Firebase refresh token
 * (DayRhythmNative.setCloudAuth); an ID token is minted from it via securetoken.googleapis.com.
 * {@link AuthSeal} keeps both tokens encrypted on disk.
 */
final class FirebaseRestAuth {
    private static final String PREFS = "dayrhythm_cloud_auth_prefs";

    private static volatile String idToken;
    private static volatile long idTokenExpiresAtMs;
    private static volatile Context appContext;

    private FirebaseRestAuth() {
    }

    /** {apiKey, projectId, databaseId, uid, refreshToken, idToken} from the web app; {} means signed out. */
    static void saveAuth(Context context, String json) throws Exception {
        JSONObject o = new JSONObject(json); // validate
        boolean accountLeft;
        synchronized (FirebaseRestAuth.class) {
            JSONObject saved = readAuth(context);
            // The page sends {} before a new account. The uid check covers an older web bundle that did not.
            accountLeft = o.length() == 0 || (saved != null && !saved.optString("uid").equals(o.optString("uid")));
            if (accountLeft) {
                idToken = null;
                idTokenExpiresAtMs = 0;
            }
            // Never fall back to plaintext; only make sure the previous account does not stay behind.
            if (!store(context, o) && accountLeft) AuthSeal.clear(prefs(context));
            String directId = o.optString("idToken", "");
            if (!directId.isEmpty()) {
                idToken = directId;
                idTokenExpiresAtMs = expiryMs(directId, System.currentTimeMillis() + 3500_000L);
            }
        }
        if (accountLeft) AccountDataWipe.run(context);
    }

    /** Synchronized: a read may rewrite an old plaintext entry and must not undo a concurrent sign-out. */
    static synchronized JSONObject readAuth(Context context) {
        try {
            JSONObject o = AuthSeal.read(prefs(context));
            if (o == null || o.optString("uid").isEmpty()) return null;
            return o;
        } catch (Exception e) {
            return null;
        }
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static boolean store(Context context, JSONObject auth) {
        boolean stored = AuthSeal.write(prefs(context), auth);
        if (!stored) Log.w("FirebaseRestAuth", "Keystore encryption failed; tokens not saved");
        return stored;
    }

    /** The JWT's own expiry; the page may hand over a token that is already old. */
    static long expiryMs(String jwt, long fallback) {
        try {
            String payload = jwt.split("\\.")[1];
            long exp = new JSONObject(new String(java.util.Base64.getUrlDecoder().decode(payload),
                    java.nio.charset.StandardCharsets.UTF_8)).optLong("exp");
            return exp > 0 ? exp * 1000L : fallback;
        } catch (Exception unreadable) {
            return fallback;
        }
    }

    /** OkHttp authenticator: after a 401, mint a new token and repeat the request once. */
    static Request retryUnauthorized(Response response) {
        String sent = response.request().header("Authorization");
        Context app = appContext;
        if (sent == null || app == null || response.priorResponse() != null) return null;
        try {
            JSONObject auth = readAuth(app);
            if (auth == null) return null;
            if (sent.equals("Bearer " + idToken)) idTokenExpiresAtMs = 0;
            String fresh = "Bearer " + getIdToken(app, auth);
            return fresh.equals(sent) ? null : response.request().newBuilder().header("Authorization", fresh).build();
        } catch (Exception failure) {
            return null;
        }
    }

    static String getIdToken(Context context, JSONObject auth) throws Exception {
        appContext = context.getApplicationContext();
        if (idToken != null && System.currentTimeMillis() < idTokenExpiresAtMs - 60_000L) return idToken;
        String directId = auth.optString("idToken", "");
        if (!directId.isEmpty() && idToken == null) {
            idToken = directId;
            idTokenExpiresAtMs = expiryMs(directId, System.currentTimeMillis() + 1800_000L);
            if (System.currentTimeMillis() < idTokenExpiresAtMs - 60_000L) return idToken;
        }
        String refresh = auth.optString("refreshToken", "");
        if (refresh.isEmpty()) {
            if (idToken != null) return idToken;
            throw new IllegalStateException("no token available");
        }
        RequestBody form = new FormBody.Builder()
                .add("grant_type", "refresh_token")
                .add("refresh_token", refresh)
                .build();
        Request req = new Request.Builder()
                .url("https://securetoken.googleapis.com/v1/token?key=" + auth.getString("apiKey"))
                .post(form)
                .build();
        try (Response res = FirestoreSignalTransport.HTTP.newCall(req).execute()) {
            if (!res.isSuccessful() || res.body() == null) {
                if (idToken != null) return idToken;
                throw new IllegalStateException("token " + res.code());
            }
            JSONObject j = new JSONObject(res.body().string());
            synchronized (FirebaseRestAuth.class) {
                // Signed out or switched during the request: saving now would bring the old account back.
                JSONObject current = readAuth(context);
                if (current == null || !current.optString("uid").equals(auth.optString("uid"))) {
                    throw new IllegalStateException("account changed");
                }
                idToken = j.getString("id_token");
                idTokenExpiresAtMs = System.currentTimeMillis() + j.optLong("expires_in", 3600) * 1000L;
                String newRefresh = j.optString("refresh_token", "");
                if (!newRefresh.isEmpty() && !newRefresh.equals(auth.optString("refreshToken"))) {
                    auth.put("refreshToken", newRefresh);
                    store(context, auth);
                }
                return idToken;
            }
        }
    }
}
