import sys
from pathlib import Path
from zipfile import ZipFile

BASELINE = 14_483_249  # v2.0.931 DayRhythm-OnePlus12R.apk
MAX_GROWTH = 30 * 1024 * 1024
RUNTIMES = ("libonnxruntime.so", "libonnxruntime4j_jni.so", "libdayrhythm_llm.so")


def check(apk):
    size = apk.stat().st_size
    growth = size - BASELINE
    print(f"APK {size} bytes. Growth from v2.0.931: {growth} bytes ({growth / 2**20:+.2f} MiB).")
    if growth > MAX_GROWTH:
        raise SystemExit("APK growth exceeds the 30 MiB budget.")
    with ZipFile(apk) as archive:
        for runtime in RUNTIMES:
            entries = [name for name in archive.namelist() if name.endswith(f"/{runtime}")]
            if entries != [f"lib/arm64-v8a/{runtime}"]:
                raise SystemExit(f"Expected exactly one arm64 copy of {runtime}; found {entries}.")


if __name__ == "__main__":
    check(Path(sys.argv[1]))
