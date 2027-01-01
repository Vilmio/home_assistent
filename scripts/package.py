"""Validate the public release tree and build a reproducible manual install ZIP."""

import argparse
import ast
import hashlib
import json
import os
from pathlib import Path
import re
import zipfile

ROOT = Path(__file__).resolve().parents[1]
COMPONENT = ROOT / "custom_components" / "vilmio"
PROJECT = "https://github.com/Vilmio/home_assistent"
LICENSE_SHA256 = "cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30"


def require(condition, reason):
    if not condition:
        raise SystemExit(reason)


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def translation_fields(value, prefix=""):
    """Match both the field names and the format parameters in translated messages."""
    if isinstance(value, dict):
        for key, child in value.items():
            yield from translation_fields(child, f"{prefix}.{key}")
    else:
        require(isinstance(value, str) and value.strip(), f"Empty translation at {prefix}")
        yield prefix, sorted(re.findall(r"\{[^{}]+\}", value))


def validate():
    require(
        [d.name for d in COMPONENT.parent.iterdir() if d.is_dir() and not d.name.startswith((".", "_"))]
        == ["vilmio"],
        "Expected one integration under custom_components",
    )
    manifest = read_json(COMPONENT / "manifest.json")
    catalog = read_json(ROOT / "hacs.json")
    version = manifest["version"]
    require(manifest["domain"] == COMPONENT.name, "Keep domain vilmio for upgrades")
    require(manifest["name"] == catalog["name"] == "IoTMeter", "Unexpected Marketplace display name")
    require(
        manifest["documentation"] == PROJECT and manifest["issue_tracker"] == PROJECT + "/issues",
        "Wrong project URL",
    )
    require(manifest["config_flow"] and manifest["codeowners"], "Missing config flow or code owners")
    require(not catalog.get("zip_release"), "Use repository downloads in Marketplace")
    require(re.fullmatch(r"\d+\.\d+\.\d+(?:(?:a|b|rc)\d+)?", version), "Invalid release version")
    if os.environ.get("GITHUB_REF_TYPE") == "tag":
        require(os.environ["GITHUB_REF_NAME"] == version, "Tag must match manifest.version")
    dashboard = ast.parse((COMPONENT / "dashboard.py").read_text(encoding="utf-8"))
    versions = [
        ast.literal_eval(stmt.value)
        for stmt in dashboard.body
        if isinstance(stmt, ast.Assign)
        and any(isinstance(t, ast.Name) and t.id == "VERSION" for t in stmt.targets)
    ]
    require(versions == [version], "Dashboard and integration versions differ")
    en, cs = (
        dict(translation_fields(read_json(COMPONENT / "translations" / f"{lang}.json")))
        for lang in ("en", "cs")
    )
    require(en == cs, "Incomplete translations or mismatched placeholders")
    require(
        hashlib.sha256((ROOT / "LICENSE").read_bytes()).hexdigest() == LICENSE_SHA256,
        "Expected the complete Apache 2.0 license in LICENSE",
    )
    for filename in ("README.md", "README.cs.md"):
        text = (ROOT / filename).read_text(encoding="utf-8")
        require(version in text and catalog["homeassistant"] in text, f"Update {filename} for this version")
        for marker in ("start", "end"):
            require(
                text.count(f"<!-- ha-marketplace:exclude-{marker} -->") == 1,
                f"Installation markers in {filename}",
            )
        require(
            "repository=home_assistent&category=integration" in text and "domain=vilmio" in text,
            f"Check install links in {filename}",
        )
        for local in re.findall(r"\]\((?!https?://|#)([^)]+)\)", text):
            require((ROOT / local.split("#", 1)[0]).exists(), f"Missing file in {filename}: {local}")
    require(f"## {version}" in (ROOT / "CHANGELOG.md").read_text(encoding="utf-8"), "Missing release notes")
    for rel in (
        "brand/icon.png",
        "config_flow.py",
        "__init__.py",
        "frontend/appearance.js",
        "frontend/iotmeter-card.js",
        "frontend/evse-card.js",
        "vilmio_local/__init__.py",
    ):
        require((COMPONENT / rel).is_file(), f"Missing {rel}")
    return version


def files():
    for path in sorted(COMPONENT.rglob("*")):
        require(not path.is_symlink(), f"Unexpected symlink {path}")
        if path.is_dir() or "__pycache__" in path.parts or path.name == ".DS_Store":
            continue
        rel = path.relative_to(ROOT)
        require(not any(p.startswith(".") for p in rel.parts), f"Hidden file {rel}")
        require(
            path.name == "py.typed" or path.suffix in {".js", ".json", ".png", ".py"},
            f"Unexpected component file {rel}",
        )
        if path.suffix == ".json":
            read_json(path)
        yield path
    yield ROOT / "LICENSE"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Validate without creating files")
    args = parser.parse_args()
    version = validate()
    members = list(files())
    print(f"IoTMeter {version}: {len(members)-1} component files plus license")
    if args.check:
        return
    target = ROOT / "dist" / f"IoTMeter-{version}.zip"
    target.parent.mkdir(exist_ok=True)
    with zipfile.ZipFile(target, "w") as archive:
        for path in members:
            info = zipfile.ZipInfo(path.relative_to(ROOT).as_posix())
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, path.read_bytes(), compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    with zipfile.ZipFile(target) as archive:
        require(archive.testzip() is None, "ZIP verification failed")
        for path in members:
            require(archive.read(path.relative_to(ROOT).as_posix()) == path.read_bytes(), "File mismatch")
    digest = hashlib.sha256(target.read_bytes()).hexdigest()
    target.with_suffix(".zip.sha256").write_text(f"{digest}  {target.name}\n", encoding="ascii")
    print(f"{target.name}  SHA-256 {digest}")


if __name__ == "__main__":
    main()
