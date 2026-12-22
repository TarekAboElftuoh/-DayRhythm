package app.dayrhythm.mobile;

import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.util.Locale;

/**
 * Enforces HTTPS-only, official DayRhythm GitHub release asset URLs and validates every
 * redirect hop before opening a download stream.
 */
final class TrustedUpdateUrl {
    private static final int MAX_REDIRECTS = 5;

    private TrustedUpdateUrl() {
    }

    /** True only for HTTPS github.com/<BuildConfig.GITHUB_REPO>/releases/download/<tag>/<asset>. */
    static boolean isTrustedReleaseAssetUrl(String rawUrl, String requiredSuffix) {
        if (rawUrl == null) return false;
        String trimmed = rawUrl.trim();
        if (trimmed.isEmpty()) return false;
        try {
            URI uri = new URI(trimmed);
            if (!isHttpsDefaultPortNoUserInfo(uri)) return false;
            String host = uri.getHost();
            if (host == null || !"github.com".equalsIgnoreCase(host)) return false;
            if (uri.getRawQuery() != null || uri.getRawFragment() != null) return false;
            return isTrustedReleaseAssetPath(uri.getRawPath(), requiredSuffix);
        } catch (Exception ignored) {
            return false;
        }
    }

    private static boolean isTrustedReleaseAssetPath(String rawPath, String requiredSuffix) {
        String repo = BuildConfig.GITHUB_REPO;
        if (repo == null || repo.trim().isEmpty() || !repo.contains("/")) return false;
        if (rawPath == null || rawPath.isEmpty()) return false;
        String lower = rawPath.toLowerCase(Locale.US);
        if (lower.contains("..") || lower.contains("\\") || lower.contains("%2e")
                || lower.contains("%2f") || lower.contains("%5c") || lower.contains("%00")) {
            return false;
        }
        String prefix = "/" + repo.trim().toLowerCase(Locale.US) + "/releases/download/";
        if (!lower.startsWith(prefix)) return false;
        String rest = lower.substring(prefix.length());
        int slash = rest.indexOf('/');
        if (slash <= 0 || slash >= rest.length() - 1) return false;
        if (requiredSuffix != null && !requiredSuffix.isEmpty()) {
            return rest.endsWith(requiredSuffix.toLowerCase(Locale.US));
        }
        return true;
    }

    private static boolean isTrustedRedirectTarget(URL url) {
        if (url == null) return false;
        try {
            URI uri = url.toURI();
            if (!isHttpsDefaultPortNoUserInfo(uri)) return false;
            String host = uri.getHost();
            if (host == null) return false;
            String lowerHost = host.toLowerCase(Locale.US);
            if ("github.com".equals(lowerHost)) {
                return isTrustedReleaseAssetPath(uri.getRawPath(), null);
            }
            return "objects.githubusercontent.com".equals(lowerHost)
                    || "release-assets.githubusercontent.com".equals(lowerHost)
                    || "github-releases.githubusercontent.com".equals(lowerHost);
        } catch (Exception ignored) {
            return false;
        }
    }

    private static boolean isHttpsDefaultPortNoUserInfo(URI uri) {
        if (uri == null || !"https".equalsIgnoreCase(uri.getScheme())) return false;
        int port = uri.getPort();
        if (port != -1 && port != 443) return false;
        return uri.getRawUserInfo() == null && uri.getUserInfo() == null;
    }

    /**
     * Opens a connection to a trusted GitHub release asset URL and manually follows up to
     * {@value #MAX_REDIRECTS} HTTPS redirects strictly within GitHub's official asset hosts.
     */
    static HttpURLConnection openTrustedDownload(
            String initialUrl,
            String requiredSuffix,
            String userAgent,
            int connectTimeoutMs,
            int readTimeoutMs
    ) throws IOException {
        if (!isTrustedReleaseAssetUrl(initialUrl, requiredSuffix)) {
            throw new IOException("Untrusted update URL");
        }
        URL current = new URL(initialUrl.trim());
        for (int hops = 0; hops <= MAX_REDIRECTS; hops++) {
            HttpURLConnection conn = (HttpURLConnection) current.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(connectTimeoutMs);
            conn.setReadTimeout(readTimeoutMs);
            if (userAgent != null && !userAgent.isEmpty()) {
                conn.setRequestProperty("User-Agent", userAgent);
            }
            int code = conn.getResponseCode();
            if (code == HttpURLConnection.HTTP_MOVED_PERM
                    || code == HttpURLConnection.HTTP_MOVED_TEMP
                    || code == HttpURLConnection.HTTP_SEE_OTHER
                    || code == 307
                    || code == 308) {
                String location = conn.getHeaderField("Location");
                conn.disconnect();
                if (location == null || location.trim().isEmpty()) {
                    throw new IOException("Redirect without Location header");
                }
                URL next = new URL(current, location.trim());
                if (!isTrustedRedirectTarget(next)) {
                    throw new IOException("Untrusted redirect host");
                }
                current = next;
                continue;
            }
            return conn;
        }
        throw new IOException("Too many redirects");
    }
}
