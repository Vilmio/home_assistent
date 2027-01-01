# IoTMeter release notes

## 0.9.7

**Upgrade from Vilmio 0.9.6** — Keep your existing devices. Restart Home Assistant after updating, then refresh the browser. The domain `vilmio`, entity identifiers, polling intervals and sidebar URL `/vilmio-iotmeter` are unchanged.

- Find the integration and its combined dashboard under **IoTMeter**. It supports Vilmio IoTMeter, EVSE HLC and PVRouter.
- The panel and card scripts stay active while at least one device is loaded. Removing the last device unregisters the sidebar panel and extra modules. Re-adding a device reuses the static routes.
- Added English and Czech installation guides, sample dashboards, issue forms, automated validation and a repeatable manual installation archive.
- Licensed under Apache License 2.0. Requires Home Assistant 2026.12.0 or later.

Device support was exercised with simulators. Physical PVRouter operation and commands that change real charging settings still need a hardware trial.

## 0.9.6

- Reject stale confirmations and attempted writes with missing or invalid charging limits.
- Preserve meter roles through outages and restore late power readings.
- Correct units, interrupted interval changes and energy shares after missing or overlapping readings.

## 0.9.5

- Added a shared home view with EVSE and PVRouter and a dedicated station view for installations without a meter.
- Kept the history controls in place when switching periods.
