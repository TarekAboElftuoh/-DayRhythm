import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildManifestBytes,
  sha256FileHex,
  signManifestDerBase64,
  verifyManifestDerBase64,
} from '../../scripts/sign-update-manifest.mjs';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('OTA update manifest ECDSA P-256 signing', () => {
  it('generates manifest SHA-256 digests and valid DER Base64 signature with ephemeral key', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dayrhythm-ota-test-'));
    tempDirs.push(tmpDir);

    const webZip = path.join(tmpDir, 'dayrhythm-web-ota.zip');
    const apk = path.join(tmpDir, 'DayRhythm-OnePlus12R.apk');
    const winZip = path.join(tmpDir, 'DayRhythm-Portable.zip');
    fs.writeFileSync(webZip, Buffer.from('web-ota-payload'));
    fs.writeFileSync(apk, Buffer.from('android-apk-payload'));
    fs.writeFileSync(winZip, Buffer.from('windows-zip-payload'));

    const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', {
      namedCurve: 'prime256v1',
      publicKeyEncoding: { type: 'spki', format: 'der' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    const publicSpkiB64 = publicKey.toString('base64');

    const manifestBytes = buildManifestBytes('v2.0.999', [webZip, apk, winZip]);
    const sigB64 = signManifestDerBase64(manifestBytes, privateKey);

    expect(verifyManifestDerBase64(manifestBytes, sigB64, publicSpkiB64)).toBe(true);

    const tampered = Buffer.from(manifestBytes.toString('utf8').replace('v2.0.999', 'v2.0.998'), 'utf8');
    expect(verifyManifestDerBase64(tampered, sigB64, publicSpkiB64)).toBe(false);

    const parsed = JSON.parse(manifestBytes.toString('utf8')) as {
      tag: string;
      assets: Record<string, { sha256: string; size: number }>;
    };
    expect(parsed.tag).toBe('v2.0.999');
    expect(parsed.assets['dayrhythm-web-ota.zip']?.sha256).toBe(sha256FileHex(webZip));
    expect(parsed.assets['DayRhythm-OnePlus12R.apk']?.sha256).toBe(sha256FileHex(apk));
    expect(parsed.assets['DayRhythm-Portable.zip']?.sha256).toBe(sha256FileHex(winZip));
  });

  it('fails closed when private key is missing or signature uses another key', () => {
    const manifestBytes = Buffer.from('{"tag":"v2.0.1","assets":{}}\n', 'utf8');
    expect(() => signManifestDerBase64(manifestBytes, '')).toThrow(/OTA_SIGNING_PRIVATE_KEY/);

    const pairA = crypto.generateKeyPairSync('ec', {
      namedCurve: 'prime256v1',
      publicKeyEncoding: { type: 'spki', format: 'der' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    const pairB = crypto.generateKeyPairSync('ec', {
      namedCurve: 'prime256v1',
      publicKeyEncoding: { type: 'spki', format: 'der' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });

    const sigA = signManifestDerBase64(manifestBytes, pairA.privateKey);
    expect(verifyManifestDerBase64(manifestBytes, sigA, pairB.publicKey.toString('base64'))).toBe(false);
  });

  it('pins the exact same SPKI DER Base64 public key in both Windows and Android verifiers', () => {
    const cs = fs.readFileSync(path.resolve('native/windows-dotnet/UpdateSignatureVerifier.cs'), 'utf8');
    const java = fs.readFileSync(
      path.resolve('native/android-webkit/app/src/main/java/app/dayrhythm/mobile/UpdateManifestVerifier.java'),
      'utf8',
    );
    const keyRegex = /"(MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE[A-Za-z0-9+/=]+)"/;
    const csMatch = cs.match(keyRegex);
    const javaMatch = java.match(keyRegex);

    expect(csMatch?.[1]).toBeTruthy();
    expect(javaMatch?.[1]).toBe(csMatch?.[1]);
  });
});
