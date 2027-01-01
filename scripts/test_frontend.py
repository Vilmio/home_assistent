"""Run offline UI tests in the browser engines supported by each test."""

import argparse
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
BOTH = ("station", "scroll", "recovery", "theme", "intervals", "wizard", "energy", "shares")
CHROMIUM = ("card", "evdetail", "unified", "iotmeter_card", "history")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("browser", choices=("chromium", "webkit"))
    engine = parser.parse_args().browser
    tests = BOTH + (CHROMIUM if engine == "chromium" else ())
    for test in tests:
        cmd = [sys.executable, "-B", f"tests/check_{test}.py"]
        if test in BOTH:
            cmd.extend(["--browser", engine])
        print(f"Testing {test} in {engine}", flush=True)
        subprocess.run(cmd, check=True, cwd=ROOT, timeout=180)
    print(f"Passed all {len(tests)} {engine} suites")


if __name__ == "__main__":
    main()
