"""Run library tests plus a real Home Assistant test inside the HA image."""

import runpy
import sys
import unittest
from pathlib import Path

TESTS = Path(__file__).resolve().parent

if __name__ == "__main__":
    # Az za standardni knihovnou, aby select.py v integraci neprekryl modul select.
    sys.path.append(str(TESTS.parent / "custom_components" / "vilmio"))
    suite = unittest.defaultTestLoader.discover(str(TESTS))
    if not unittest.TextTestRunner().run(suite).wasSuccessful():
        sys.exit(1)
    if "--ha" in sys.argv:
        runpy.run_path(str(TESTS / "check_ha.py"), run_name="__main__")
