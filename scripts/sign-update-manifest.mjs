import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const MANIFEST_FILENAME = 'update-manifest.json';
export const MANIFEST_SIG_FILENAME = 'update-manifest.json.sig';

/**
 * Compute lowercase hex SHA-256 digest of a file.
 * @param {string} filePath
 * @returns {string}
 */
export function sha256FileHex(filePath) {
  const data = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(data).digest('hex');
}

/**
 * Build deterministic manifest JSON buffer for a list of release asset paths.
 * Schema matches both UpdateSignatureVerifier.cs and UpdateManifestVerifier.java.
 * @param {string} tag
 * @param {string[]} assetPaths
 * @returns {Buffer}
 */
export function buildManifestBytes(tag, assetPaths) {
  const trimmedTag = String(tag ?? '').trim();
  if (!trimmedTag) throw new Error('Manifest tag is required');

  const uniquePaths = [...new Set(assetPaths)].filter((p) => {
    const base = path.basename(p);
    return base !== MANIFEST_FILENAME && base !== MANIFEST_SIG_FILENAME;
  });
  uniquePaths.sort((a, b) => path.basename(a).localeCompare(path.basename(b), 'en'));

  if (uniquePaths.length === 0) {
    throw new Error('At least one release asset is required for update-manifest.json');
  }

  /** @type {Record<string, { sha256: string, size: number }>} */
  const assets = {};
  for (const filePath of uniquePaths) {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) continue;
    assets[path.basename(filePath)] = {
      sha256: sha256FileHex(filePath),
      size: stat.size,
    };
  }

  if (Object.keys(assets).length === 0) {
    throw new Error('No regular files found for update-manifest.json');
  }

  const payload = { tag: trimmedTag, assets };
  return Buffer.from(JSON.stringify(payload, null, 2) + '\n', 'utf8');
}

/**
 * Sign manifest bytes with ECDSA P-256 (SHA-256) and return Base64-encoded ASN.1 DER signature.
 * Compatible with .NET DSASignatureFormat.Rfc3279DerSequence and Java SHA256withECDSA.
 * @param {Buffer} manifestBytes
 * @param {string} privateKeyPem
 * @returns {string}
 */
export function signManifestDerBase64(manifestBytes, privateKeyPem) {
  const keyPem = String(privateKeyPem ?? '').trim();
  if (!keyPem) throw new Error('OTA_SIGNING_PRIVATE_KEY is missing or empty');

  const privateKey = crypto.createPrivateKey(keyPem);
  if (privateKey.asymmetricKeyType !== 'ec' || privateKey.asymmetricKeyDetails?.namedCurve !== 'prime256v1') {
    throw new Error('OTA_SIGNING_PRIVATE_KEY must be an ECDSA P-256 (prime256v1) private key');
  }

  const derSig = crypto.sign('sha256', manifestBytes, {
    key: privateKey,
    dsaEncoding: 'der',
  });
  return derSig.toString('base64');
}

/**
 * Verify a Base64 ASN.1 DER ECDSA-SHA256 signature against a SPKI DER Base64 or PEM public key.
 * @param {Buffer} manifestBytes
 * @param {string} signatureBase64
 * @param {string} publicKeySpkiB64OrPem
 * @returns {boolean}
 */
export function verifyManifestDerBase64(manifestBytes, signatureBase64, publicKeySpkiB64OrPem) {
  const rawKey = String(publicKeySpkiB64OrPem ?? '').trim();
  if (!rawKey) return false;
  const publicKey = rawKey.includes('BEGIN PUBLIC KEY')
    ? crypto.createPublicKey(rawKey)
    : crypto.createPublicKey({ key: Buffer.from(rawKey, 'base64'), format: 'der', type: 'spki' });
  const derSig = Buffer.from(String(signatureBase64 ?? '').trim(), 'base64');
  return crypto.verify('sha256', manifestBytes, { key: publicKey, dsaEncoding: 'der' }, derSig);
}

function parseArgs(argv) {
  const args = { tag: '', dir: '', out: '', files: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--tag' && argv[i + 1]) args.tag = argv[++i];
    else if (a === '--dir' && argv[i + 1]) args.dir = argv[++i];
    else if (a === '--out' && argv[i + 1]) args.out = argv[++i];
    else args.files.push(a);
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const privateKeyPem = process.env.OTA_SIGNING_PRIVATE_KEY ?? '';
  if (!privateKeyPem.trim()) {
    console.error('ERROR: OTA_SIGNING_PRIVATE_KEY environment variable is required.');
    process.exit(1);
  }

  const assetPaths = [...args.files];
  if (args.dir) {
    for (const entry of fs.readdirSync(args.dir)) {
      const full = path.join(args.dir, entry);
      if (fs.statSync(full).isFile()) assetPaths.push(full);
    }
  }

  const outDir = args.out || process.cwd();
  fs.mkdirSync(outDir, { recursive: true });

  const manifestBytes = buildManifestBytes(args.tag, assetPaths);
  const sigB64 = signManifestDerBase64(manifestBytes, privateKeyPem);

  fs.writeFileSync(path.join(outDir, MANIFEST_FILENAME), manifestBytes);
  fs.writeFileSync(path.join(outDir, MANIFEST_SIG_FILENAME), sigB64 + '\n', 'utf8');
  console.log(`Signed ${MANIFEST_FILENAME} (${assetPaths.length} asset(s)) for ${args.tag}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
