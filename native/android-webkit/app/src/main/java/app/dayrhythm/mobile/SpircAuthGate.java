package app.dayrhythm.mobile;

/**
 * Stops the reconnect loop once the broker refuses a token (401/403). The same credentials are never sent again;
 * new ones open the gate. Main thread only.
 */
final class SpircAuthGate {
    private String refused;

    static boolean isAuthFailure(int httpCode) {
        return httpCode == 401 || httpCode == 403;
    }

    void refuse(String url, String token) {
        refused = key(url, token);
    }

    void open() {
        refused = null;
    }

    /** True after a refusal, until a connection works again: retrying needs new credentials, not time. */
    boolean isStopped() {
        return refused != null;
    }

    boolean allows(String url, String token) {
        return !key(url, token).equals(refused);
    }

    private static String key(String url, String token) {
        return url + "\n" + (token == null ? "" : token);
    }
}
