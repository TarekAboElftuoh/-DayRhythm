#!/usr/bin/env bash
# Publishes only what this workflow run built: the hashes come from the build jobs' outputs.
set -euo pipefail

if [ -z "${OTA_SIGNING_PRIVATE_KEY:-}" ]; then
  echo "::error::Missing required secret OTA_SIGNING_PRIVATE_KEY for signed OTA release."
  exit 1
fi
TAG="v${APP_VERSION:?}"

SUMS=$(printf '%s\n%s\n' "$ANDROID_SHA256" "$WINDOWS_SHA256" | tr -d '\r' | sed '/^$/d')
NAMES=$(printf '%s\n' "$SUMS" | sed -E 's/^[0-9a-f]{64} [ *]//' | LC_ALL=C sort)
EXPECTED=$(printf '%s\n' DayRhythm-OnePlus12R.apk DayRhythm-Portable.zip DayRhythm-Setup.exe android-native.json windows-native.json | LC_ALL=C sort)
if [ "$NAMES" != "$EXPECTED" ] || [ "$(ls -A release-assets | LC_ALL=C sort)" != "$EXPECTED" ]; then
  echo "::error::Release files differ from the expected set."
  exit 1
fi
(cd release-assets && printf '%s\n' "$SUMS" | sha256sum --strict --check -)

mkdir -p release-ota
(cd dist && zip -qr ../release-assets/dayrhythm-web-ota.zip .)
node scripts/sign-update-manifest.mjs --tag "$TAG" --dir release-assets --out release-ota
mv release-assets/dayrhythm-web-ota.zip release-ota/

bash scripts/create-draft-release.sh
gh release upload "$TAG" release-assets/* --repo "$GITHUB_REPOSITORY" --clobber
gh release edit "$TAG" --repo "$GITHUB_REPOSITORY" --draft=false --latest=false
# Runs can finish out of order, so "latest" always goes to the highest published version.
PUBLISHED=$(gh release list --repo "$GITHUB_REPOSITORY" --exclude-drafts --exclude-pre-releases --limit 100 --json tagName --jq '.[].tagName')
NEWEST=$(printf '%s\n' "$PUBLISHED" "$TAG" | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' | sort -V | tail -n 1)
gh release edit "$NEWEST" --repo "$GITHUB_REPOSITORY" --latest
# Housekeeping only: a failure here must not fail a release that is already out.
node scripts/prune-releases.mjs "$TAG" "$NEWEST" || echo "::warning::Release pruning failed."
