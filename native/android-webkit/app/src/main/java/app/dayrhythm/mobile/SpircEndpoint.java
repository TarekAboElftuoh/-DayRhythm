package app.dayrhythm.mobile;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;

import org.json.JSONObject;

/** Where the background Spirc socket connects, and with which token. */
final class SpircEndpoint {
    private static final String DEFAULT_SPIRC_BROKER_WSS = "wss://dayrhythm-spirc-broker.tarek13us.workers.dev";

    private SpircEndpoint() {
    }

    /** The configured address with the account uid, or "" when signed out without one. */
    static String resolve(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(MainActivity.PREFS_NAME, Context.MODE_PRIVATE);
        String saved = prefs.getString(MainActivity.KEY_REMOTE_WS_URL, BuildConfig.REMOTE_WS_URL);
        String uid = CloudSignalClient.getSavedUid(context);
        String base = saved != null ? saved.trim() : "";
        if (base.isEmpty() || (!base.startsWith("ws://") && !base.startsWith("wss://"))) {
            if (uid != null && !uid.isEmpty()) {
                return DEFAULT_SPIRC_BROKER_WSS + "/ws?uid=" + Uri.encode(uid);
            }
            return "";
        }
        if (uid != null && !uid.isEmpty() && !base.contains("uid=")) {
            return base + (base.contains("?") ? "&" : "?") + "uid=" + Uri.encode(uid);
        }
        return base;
    }

    /** Only our own broker, over TLS, may receive the Firebase token: it opens the whole account. */
    static boolean isOwnBroker(String wsUrl) {
        Uri uri = Uri.parse(wsUrl);
        return "wss".equals(uri.getScheme()) && Uri.parse(DEFAULT_SPIRC_BROKER_WSS).getHost().equals(uri.getHost());
    }

    /** A custom server's token is written in its address: it is sent as a header, never in the URL. */
    static String withoutToken(String wsUrl) {
        Uri uri = Uri.parse(wsUrl);
        if (uri.getQueryParameter("token") == null) return wsUrl;
        Uri.Builder stripped = uri.buildUpon().clearQuery();
        for (String key : uri.getQueryParameterNames()) {
            if (!"token".equals(key)) stripped.appendQueryParameter(key, uri.getQueryParameter(key));
        }
        return stripped.build().toString();
    }

    /** Blocking. The saved copy of the ID token may be hours old, so a cold start mints one from the refresh token. */
    static String freshIdToken(Context context) throws Exception {
        JSONObject auth = FirebaseRestAuth.readAuth(context);
        if (auth == null) return null;
        if (!auth.optString("refreshToken").isEmpty()) auth.remove("idToken");
        return FirebaseRestAuth.getIdToken(context, auth);
    }
}
