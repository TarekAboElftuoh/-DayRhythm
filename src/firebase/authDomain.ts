/**
 * Windows WebView2 maps the whole app host (`<project>.web.app`) to the local www folder, so
 * Firebase's `/__/auth/handler` there is a local 404 and sign-in stalls right after Google's
 * "Continue". On that shell the auth handler must live on the real Firebase host instead.
 */
type AuthConfig = { projectId: string; authDomain: string };

export function resolveAuthDomain(
  config: AuthConfig,
  win: { __DAYRHYTHM_BORDERLESS__?: boolean } | undefined = typeof window === 'undefined' ? undefined : window
): string {
  return win?.__DAYRHYTHM_BORDERLESS__ ? `${config.projectId}.firebaseapp.com` : config.authDomain;
}
