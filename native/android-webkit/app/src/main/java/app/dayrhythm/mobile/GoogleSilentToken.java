package app.dayrhythm.mobile;

import android.accounts.Account;

import com.google.android.gms.auth.api.identity.AuthorizationClient;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.ClearTokenRequest;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.Scope;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.Arrays;
import java.util.List;

/**
 * Renews the page's Google access token from the phone's own account, with no screen and no client secret.
 * Google answers without asking only for access the user already granted to this project. Anything else is
 * reported as "no token"; the consent screen it offers is never opened.
 */
final class GoogleSilentToken {
    /** Same list as CALENDAR_SCOPES in googleOAuthStorage.ts. */
    private static final List<Scope> SCOPES = Arrays.asList(
            new Scope("https://www.googleapis.com/auth/calendar.events"),
            new Scope("https://www.googleapis.com/auth/calendar.calendarlist.readonly"),
            new Scope("https://www.googleapis.com/auth/drive.appdata"));
    private static volatile String lastToken = "";

    private GoogleSilentToken() {
    }

    static void request(MainActivity activity, String requestId, String email) {
        if (email == null || email.isEmpty()) {
            reply(activity, requestId, "");
            return;
        }
        try {
            AuthorizationClient client = Identity.getAuthorizationClient(activity.getApplicationContext());
            String used = lastToken;
            lastToken = "";
            if (used.isEmpty()) {
                authorize(client, activity, requestId, email);
                return;
            }
            // The page asks again only when a token expired or was rejected: never hand back the cached one.
            client.clearToken(ClearTokenRequest.builder().setToken(used).build())
                    .addOnCompleteListener(done -> authorize(client, activity, requestId, email));
        } catch (RuntimeException unavailable) {
            reply(activity, requestId, "");
        }
    }

    private static void authorize(AuthorizationClient client, MainActivity activity, String requestId, String email) {
        try {
            AuthorizationRequest request = AuthorizationRequest.builder()
                    .setRequestedScopes(SCOPES)
                    .setAccount(new Account(email, "com.google"))
                    .build();
            client.authorize(request).addOnCompleteListener(task -> {
                AuthorizationResult result = task.isSuccessful() ? task.getResult() : null;
                String token = result == null || result.hasResolution() ? null : result.getAccessToken();
                lastToken = token == null ? "" : token;
                reply(activity, requestId, lastToken);
            });
        } catch (RuntimeException unavailable) {
            reply(activity, requestId, "");
        }
    }

    private static void reply(MainActivity activity, String requestId, String token) {
        try {
            String json = new JSONObject().put("id", requestId).put("token", token).toString();
            BridgeUiCalls.deliverToApp(activity, "__onNativeGoogleToken", json);
        } catch (JSONException impossible) {
            // The page's own timeout answers.
        }
    }
}
