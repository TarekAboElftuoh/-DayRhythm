"""Prints the test count of every Android JVM test class and fails when a class in the source did not run."""
import os
import sys
import xml.etree.ElementTree as ET
from pathlib import Path


def report(app, task):
    sources = app / "src/test/java"
    expected = {".".join(p.relative_to(sources).with_suffix("").parts) for p in sources.rglob("*Test.java")}
    rows, problems = [], []
    totals = {"tests": 0, "failures": 0, "errors": 0, "skipped": 0}
    for name in sorted(expected):
        result = app / f"build/test-results/{task}/TEST-{name}.xml"
        if not result.is_file():
            problems.append(f"{name} did not run")
            continue
        suite = ET.parse(result).getroot()
        counts = {key: int(suite.get(key, 0)) for key in totals}
        rows.append((name.rsplit(".", 1)[-1], counts))
        for key in totals:
            totals[key] += counts[key]
        if counts["tests"] <= counts["skipped"]:
            problems.append(f"{name} ran no test")
        if counts["failures"] or counts["errors"]:
            problems.append(f"{name} has failing tests")
    summary = (f"Android JVM tests: {totals['tests']} tests in {len(rows)} of {len(expected)} classes, "
               f"{totals['failures'] + totals['errors']} failed, {totals['skipped']} skipped")
    for name, counts in rows:
        print(f"{counts['tests']:4d}  {name}")
    print(summary)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as out:
            out.write(summary + "\n")
    if not expected:
        problems.append(f"no test classes found under {sources}")
    for problem in problems:
        print(f"::error::{problem}")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(report(Path(sys.argv[1]), sys.argv[2]))
