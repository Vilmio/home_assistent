# Publishing IoTMeter

The repository is [Vilmio/home_assistent](https://github.com/Vilmio/home_assistent). Keep the domain `vilmio` for installations originally named Vilmio. The Marketplace and Home Assistant search name comes from `hacs.json` and `custom_components/vilmio/manifest.json`.

## Check a release locally

Use a clean checkout with Python 3.13, Docker, Ruff and Playwright installed. The tests use simulated devices with no connection to a real charger. The container mounts only the checkout and creates its own configuration.

```bash
python -m pip install ruff==0.4.10 playwright==1.64.1
python -m playwright install chromium webkit
ruff check custom_components/vilmio tests scripts
ruff format --check custom_components/vilmio tests scripts
python scripts/test_frontend.py chromium
python scripts/test_frontend.py webkit
docker run --rm --network bridge --log-driver none -v "$PWD:/test:ro" -w /test \
  -e DISABLE_JEMALLOC=true --entrypoint python ghcr.io/home-assistant/home-assistant:2026.12.4 \
  -B tests/run.py --ha
docker run --rm --platform linux/amd64 --network none -v "$PWD:/github/workspace:ro" ghcr.io/home-assistant/hassfest
python scripts/package.py
```

Generate the example screenshots from mock data with `python tests/render_screenshots.py`. Check the release notes, README links and both translations. Keep production exports, secrets and personal readings out of the repository.

## Prepare the GitHub project

1. Set a description, topics and enable Issues. The repository must be public, with an identifiable open-source license.
2. Check both READMEs and change the version in the manifest, dashboard module URLs and changelog together.
3. Review the release branch before merging. Check how a new user adds the repository using the badge and how an existing installation upgrades. For tester builds, use a GitHub pre-release with its own matching manifest version.
4. Require passing Marketplace validation, Hassfest and IoTMeter tests on the exact commit to be released. Keep all Marketplace validation checks enabled.
5. Publish a full GitHub release from that commit with the exact version as the tag. Copy the corresponding changelog section into its notes. The Marketplace downloads the integration from the repository. The archive under `dist/` is for optional manual installation and contains `custom_components/vilmio/` plus the license. Keep `zip_release` unset for this layout.

## Submit to the catalog once

From a maintainer’s personal fork of [hacs/default](https://github.com/hacs/default), create a branch off the current `master`. Insert `"Vilmio/home_assistent"` alphabetically in the root `integration` JSON list. Make sure the diff adds only one entry. Use the upstream pull request form, providing the actual full release URL and successful Marketplace and Hassfest run URLs. Allow edits by maintainers. After acceptance, publish subsequent versions from this same repository.

- [Marketplace integration guide](https://contributors.home-assistant.io/marketplace/guides/integrations/)
- [Validation checks](https://contributors.home-assistant.io/marketplace/reference/validation/)
- [Catalog submission](https://contributors.home-assistant.io/marketplace/guides/catalog/)
