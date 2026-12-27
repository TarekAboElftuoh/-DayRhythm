import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** Release and Android privacy rules that no compiler checks, read from the shipped sources. */
const ANDROID = 'native/android-webkit/app/src/main/';
const JAVA = `${ANDROID}java/app/dayrhythm/mobile/`;
const read = (path: string) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const workflow = read('.github/workflows/build-apps.yml');

describe('release security', () => {
  it('passes no secret except the public OAuth client id to the web bundle', () => {
    const injected = [...workflow.matchAll(/^\s*(VITE_\w+):.*\b(?:secrets|vars)\./gm)].map((m) => m[1]);
    expect(injected).toEqual(['VITE_GOOGLE_OAUTH_CLIENT_ID']);
  });

  it('does not hand the sync broker token to the Windows build', () => {
    expect(workflow).not.toContain('SPIRC_AUTH_TOKEN');
    expect(read('.github/workflows/build-windows.yml')).not.toContain('SPIRC_AUTH_TOKEN');
    expect(read('native/windows-dotnet/AppConfig.cs')).not.toContain('DAYRHYTHM_SPIRC_AUTH_TOKEN');
    expect(read('src/services/spirc/wsTransport.ts')).not.toContain('VITE_SPIRC_AUTH_TOKEN');
  });

  it('has no client secret or browser token exchange', () => {
    for (const path of ['.env.example', 'src/services/googleOfflineAccess.ts', 'src/services/googleOfflineRefresh.ts']) {
      expect(read(path)).not.toMatch(/client_secret|oauth2\.googleapis\.com\/token|VITE_SPIRC_AUTH_TOKEN/i);
    }
  });

  it('publishes one run at a time and marks only the highest version as latest', () => {
    expect(workflow).toContain('group: publish-release');
    const publish = read('scripts/publish-release.sh');
    expect(publish).toMatch(/release edit "\$TAG" .*--draft=false --latest=false/);
    expect(publish).toMatch(/release edit "\$NEWEST" .*--latest$/m);
  });

  it('signs only files whose hashes the build jobs reported', () => {
    const publish = read('scripts/publish-release.sh');
    expect(publish.indexOf('sha256sum --strict --check')).toBeGreaterThan(0);
    expect(publish.indexOf('sha256sum --strict --check')).toBeLessThan(publish.indexOf('sign-update-manifest.mjs'));
    expect(workflow).not.toContain('release download');
  });

  it('keeps a script policy that still allows the boot-fallback reload button', async () => {
    const { createHash } = await import('node:crypto');
    const csp = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(read('index.html'))?.[1] ?? '';
    expect(/script-src ([^;]+)/.exec(csp)?.[1]).toBe("'self' https://apis.google.com");
    const handler = /onclick="([^"]+)"/.exec(read('src/main.tsx'))?.[1] ?? '';
    expect(csp).toContain(`'sha256-${createHash('sha256').update(handler).digest('base64')}'`);
  });

  it('trusts only the certificate CI signs with', () => {
    const allowlist = read(`${JAVA}ApkCertAllowlist.java`);
    const ciPin = /ANDROID_CERT_SHA256 \|\| '([0-9a-f]{64})'/.exec(workflow)?.[1];
    expect(ciPin).toBeTruthy();
    expect(allowlist.match(/[0-9a-f]{64}/g)).toEqual([ciPin]);
  });
});

describe('Android account data', () => {
  it('stays out of Android backup', () => {
    expect(read(`${ANDROID}AndroidManifest.xml`)).toContain('android:allowBackup="false"');
  });

  it('is deleted on sign-out and on a direct account switch', () => {
    expect(read('src/app/useNativeAccountAuth.ts')).toContain("setCloudAuth?.('{}')");
    const auth = read(`${JAVA}FirebaseRestAuth.java`);
    expect(auth).toMatch(/accountLeft = o\.length\(\) == 0 \|\| \(saved != null && !saved\.optString\("uid"\)\.equals\(o\.optString\("uid"\)\)\);/);
    expect(auth).toMatch(/if \(accountLeft\) \{\s*idToken = null;/);
    expect(auth).toContain('if (accountLeft) AccountDataWipe.run(context);');
    const wipe = read(`${JAVA}AccountDataWipe.java`);
    for (const call of ['queueWipe()', 'KEY_PENDING_ACTIONS', 'WidgetStore.prefs(app)', 'cancelAllActiveAlarms(app)',
      'SnoozeStore.cancelStaleSlots(app', 'LegacyVoiceprintCleanup.purge(app)']) expect(wipe).toContain(call);
    expect(read(`${JAVA}LocalSqliteStore.java`)).toMatch(/void queueWipe\(\)[\s\S]*?close\(\);\s*SQLiteDatabase\.deleteDatabase\(/);
  });

  it('keeps alarm settings, the scheduled batch and taken-dose ids, which protect the next alarms', () => {
    const wipe = read(`${JAVA}AccountDataWipe.java`);
    expect(wipe).not.toMatch(/PREFS_ALARMS[^;]*\.clear\(\)/);
    expect(wipe).not.toMatch(/scheduled_sigs_map|KEY_CACHED_SCHEDULE|last_batch_raw|recent_taken_doses/);
  });
});
