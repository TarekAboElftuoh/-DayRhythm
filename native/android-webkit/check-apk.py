import sys
from pathlib import Path
from zipfile import ZipFile

BASELINE = 14_483_249  # v2.0.931 DayRhythm-OnePlus12R.apk
MAX_GROWTH = 30 * 1024 * 1024


def check(apk):
    size = apk.stat().st_size
    growth = size - BASELINE
    print(f"APK {size} bytes. Growth from v2.0.931: {growth} bytes ({growth / 2**20:+.2f} MiB).")
    if growth > MAX_GROWTH:
        raise SystemExit("APK growth exceeds the 30 MiB budget.")
    with ZipFile(apk) as archive:
        if "AndroidManifest.xml" not in archive.namelist():
            raise SystemExit("APK is missing AndroidManifest.xml.")


if __name__ == "__main__":
    check(Path(sys.argv[1]))
