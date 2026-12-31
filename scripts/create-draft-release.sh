#!/usr/bin/env bash
set -euo pipefail

TAG="v${APP_VERSION:?}"
# A re-run keeps the run number, and devices already on that version would never see the new files.
if [ "$(gh release view "$TAG" --repo "$GITHUB_REPOSITORY" --json isDraft --jq .isDraft 2>/dev/null)" = "false" ]; then
  echo "::error::$TAG is already published. Start a new run instead of re-running this one."
  exit 1
fi
cat <<'EOF' > release-notes.md
## إيقاع اليوم | DayRhythm — تحديثات فورية (OTA) + تطبيقات أصلية خفيفة

- **تحديث فوري بدون إعادة تثبيت (`dayrhythm-web-ota.zip`):**
  - يقوم كل من تطبيق **الموبايل (Android)** وتطبيق **الكمبيوتر (Windows Setup & Portable)** بتنزيل وتطبيق هذا الملف تلقائياً في ثانيتين داخل التطبيق دون الحاجة لإعادة تحميل APK أو فك ضغط Portable في كل مرة.
- **OnePlus 12R (أندرويد):** `DayRhythm-OnePlus12R.apk`
- **الكمبيوتر (Windows 64-bit):** `DayRhythm-Setup.exe` و `DayRhythm-Portable.zip`
EOF
gh release delete "$TAG" --repo "$GITHUB_REPOSITORY" --cleanup-tag --yes 2>/dev/null || true
for attempt in 1 2 3; do
  echo "Creating release $TAG (attempt $attempt/3)..."
  if gh release create "$TAG" \
    --repo "$GITHUB_REPOSITORY" \
    --target "$GITHUB_SHA" \
    release-ota/dayrhythm-web-ota.zip \
    release-ota/update-manifest.json \
    release-ota/update-manifest.json.sig \
    --title "إيقاع اليوم | DayRhythm ($TAG)" \
    --notes-file release-notes.md \
    --draft; then
    exit 0
  fi
  echo "Attempt $attempt failed; retrying in 5s..."
  gh release delete "$TAG" --repo "$GITHUB_REPOSITORY" --cleanup-tag --yes 2>/dev/null || true
  sleep 5
done
exit 1
