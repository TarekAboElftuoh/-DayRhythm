package app.dayrhythm.mobile;

import android.content.Context;

import org.json.JSONObject;

import okhttp3.FormBody;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;

/**
 * Firebase REST auth for {@link CloudSignalClient}: the web app hands over the Firebase refresh token
 * (DayRhythmNative.setCloudAuth); an ID token is minted from it via securetoken.googleapis.com.
 */
final class FirebaseRestAuth {
    private static final String PREFS = "dayrhythm_cloud_auth_prefs";
    private static final String KEY_AUTH = "auth_json";

    private static volatile String idToken;
    private static volatile long idTokenExpiresAtMs;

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
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY_AUTH, json).apply();
            String directId = o.optString("idToken", "");
            if (!directId.isEmpty()) {
                idToken = directId;
                idTokenExpiresAtMs = System.currentTimeMillis() + 3500_000L;
            }
        }
        if (accountLeft) AccountDataWipe.run(context);
    }

    static JSONObject readAuth(Context context) {
        try {
            String raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_AUTH, null);
            if (raw == null) return null;
            JSONObject o = new JSONObject(raw);
            if (o.optString("uid").isEmpty()) return null;
            return o;
        } catch (Exception e) {
            return null;
        }
    }

    static String getIdToken(Context context, JSONObject auth) throws Exception {
        if (idToken != null && System.currentTimeMillis() < idTokenExpiresAtMs - 60_000L) return idToken;
        String directId = auth.optString("idToken", "");
        if (!directId.isEmpty() && idToken == null) {
            idToken = directId;
            idTokenExpiresAtMs = System.currentTimeMillis() + 1800_000L;
            return idToken;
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
                    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY_AUTH, auth.toString()).apply();
                }
                return idToken;
            }
        }
    }
}
