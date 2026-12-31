package app.dayrhythm.mobile;

import android.util.Log;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.concurrent.TimeUnit;

import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;

/** Firestore REST transport and typed-field helpers for the users/{uid} signal documents. */
final class FirestoreSignalTransport {
    private static final String TAG = "CloudSignalClient";
    private static final MediaType JSON = MediaType.get("application/json; charset=utf-8");

    static final OkHttpClient HTTP = new OkHttpClient.Builder()
            .connectTimeout(8, TimeUnit.SECONDS)
            .readTimeout(8, TimeUnit.SECONDS)
            .authenticator((route, response) -> FirebaseRestAuth.retryUnauthorized(response))
            .build();

    private FirestoreSignalTransport() {
    }

    /** Log-safe error text: org.json messages quote their input, which may hold tokens or alert text. */
    static String describe(Throwable t) {
        return t instanceof JSONException ? t.getClass().getSimpleName() : String.valueOf(t);
    }

    static String docName(JSONObject auth) throws Exception {
        return "projects/" + auth.getString("projectId")
                + "/databases/" + auth.getString("databaseId")
                + "/documents/users/" + auth.getString("uid");
    }

    /** GET of the user document; suffix is a sub-document path or a query string. */
    static Request getRequest(JSONObject auth, String token, String suffix) throws Exception {
        return new Request.Builder()
                .url("https://firestore.googleapis.com/v1/" + docName(auth) + suffix)
                .header("Authorization", "Bearer " + token)
                .get()
                .build();
    }

    /** documents:commit with a single write. The caller closes the response. */
    static Response postCommit(JSONObject auth, String token, JSONObject write) throws Exception {
        JSONObject body = new JSONObject().put("writes", new JSONArray().put(write));
        Request req = new Request.Builder()
                .url("https://firestore.googleapis.com/v1/projects/" + auth.getString("projectId")
                        + "/databases/" + auth.getString("databaseId") + "/documents:commit")
                .header("Authorization", "Bearer " + token)
                .post(RequestBody.create(body.toString(), JSON))
                .build();
        return HTTP.newCall(req).execute();
    }

    /** Fire-and-log commit: failures never propagate. */
    static void commit(JSONObject auth, String token, JSONObject write, String label) {
        try (Response res = postCommit(auth, token, write)) {
            Log.d(TAG, label + " commit status=" + res.code());
        } catch (Exception ex) {
            Log.w(TAG, label + " commit error: " + ex.getMessage());
        }
    }

    static JSONObject stringValue(String v) throws JSONException {
        return new JSONObject().put("stringValue", v != null ? v : "");
    }

    static JSONObject intValue(long v) throws JSONException {
        return new JSONObject().put("integerValue", String.valueOf(v));
    }

    static String getFirestoreString(JSONObject fields, String key, String fallback) {
        if (fields == null) return fallback;
        JSONObject v = fields.optJSONObject(key);
        if (v == null) return fallback;
        return v.optString("stringValue", fallback);
    }

    static int getFirestoreInt(JSONObject fields, String key, int fallback) {
        if (fields == null) return fallback;
        JSONObject v = fields.optJSONObject(key);
        if (v == null) return fallback;
        String s = v.optString("integerValue", null);
        if (s != null && !s.isEmpty()) {
            try {
                return Integer.parseInt(s);
            } catch (Exception e) {
                Log.w(TAG, "bad integerValue for " + key + ": " + describe(e));
            }
        }
        if (v.has("doubleValue")) {
            return (int) v.optDouble("doubleValue", fallback);
        }
        if (v.has("stringValue")) {
            try {
                return Integer.parseInt(v.optString("stringValue"));
            } catch (Exception e) {
                Log.w(TAG, "non-numeric stringValue for " + key);
            }
        }
        return fallback;
    }

    static long getFirestoreLong(JSONObject fields, String key, long fallback) {
        if (fields == null) return fallback;
        JSONObject v = fields.optJSONObject(key);
        if (v == null) return fallback;
        String s = v.optString("integerValue", null);
        if (s != null && !s.isEmpty()) {
            try {
                return Long.parseLong(s);
            } catch (Exception e) {
                Log.w(TAG, "bad integerValue for " + key + ": " + describe(e));
            }
        }
        if (v.has("doubleValue")) {
            return (long) v.optDouble("doubleValue", fallback);
        }
        if (v.has("stringValue")) {
            try {
                return Long.parseLong(v.optString("stringValue"));
            } catch (Exception e) {
                Log.w(TAG, "non-numeric stringValue for " + key);
            }
        }
        return fallback;
    }

    static boolean getFirestoreBool(JSONObject fields, String key) {
        JSONObject v = fields == null ? null : fields.optJSONObject(key);
        return v != null && v.optBoolean("booleanValue", false);
    }

    /** A string signal field, top-level (sync/live) or inside its "extra" map (syncSignal). */
    static String signalString(JSONObject fields, String key) {
        String top = getFirestoreString(fields, key, "");
        if (!top.isEmpty()) return top;
        return getFirestoreString(extraOf(fields), key, "");
    }

    static JSONObject extraOf(JSONObject fields) {
        JSONObject extra = fields == null ? null : fields.optJSONObject("extra");
        JSONObject map = extra == null ? null : extra.optJSONObject("mapValue");
        return map == null ? null : map.optJSONObject("fields");
    }

    /** The field map inside users/{uid}.syncSignal, or null. */
    static JSONObject syncSignalFields(JSONObject doc) {
        JSONObject fields = doc.optJSONObject("fields");
        JSONObject sig = fields == null ? null : fields.optJSONObject("syncSignal");
        JSONObject map = sig == null ? null : sig.optJSONObject("mapValue");
        return map == null ? null : map.optJSONObject("fields");
    }
}
