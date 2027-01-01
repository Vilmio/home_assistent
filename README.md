# IoTMeter for Home Assistant

[Česky](README.cs.md) · **0.9.7** · Home Assistant **2026.12.0** or later · [Apache 2.0](LICENSE)

Track grid power, metered appliances and EV charging in one view. **IoTMeter** connects directly to Vilmio devices on your local network. Start with any one device and add others later. The included panel and dashboard cards support English and Czech.

![Home overview with grid import, a heat pump, an EV charger and readings for all three phases](screenshots/overview.png)

The screenshots use simulated readings. [View the mobile panel](screenshots/mobile.png)

## Supported devices

| Device | Entities | What you can do |
| --- | ---: | --- |
| IoTMeter | 22 | Track grid import and export, inspect power, current, voltage and power factor on each phase, and monitor the AC input and relay. |
| EVSE HLC | 13 | See the charging status and reason, monitor power and energy, select a mode, set manual current, and allow or stop charging. |
| PVRouter | 16 | Track grid and regulation power, water heating, inverter battery level, AC input and relay state. |

IoTMeter and PVRouter provide read-only measurements. Every device exposes Home Assistant entities for your own dashboards and automations. For example, an automation can use just the current on L1.

<!-- ha-marketplace:exclude-start -->

## Install

As a Home Assistant administrator, open **Settings → Marketplace** and search for **IoTMeter**. If the integration is missing from the catalog, use the repository link below. Adding a repository from a link requires a GitHub connection. Choose **Install** and restart Home Assistant if prompted. [Marketplace instructions](https://www.home-assistant.io/integrations/marketplace/)

[![Open the IoTMeter repository in Home Assistant Marketplace](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=Vilmio&repository=home_assistent&category=integration)

### Manual installation

From the source archive, copy the entire [custom_components/vilmio](custom_components/vilmio) folder into the `custom_components` directory of your Home Assistant configuration. Check that the manifest is at `/config/custom_components/vilmio/manifest.json` in the container. Restart Home Assistant. The client library and panel are included.

<!-- ha-marketplace:exclude-end -->

## Connect your first device

1. Open **Settings → Devices & services → Add integration → IoTMeter**, or [start setup directly](https://my.home-assistant.io/redirect/config_flow_start/?domain=vilmio).
2. Pick the discovered device or enter its local IPv4 address. A typed address takes precedence. Check the detected model and ID before confirming.
3. For an EVSE with a password, generate a key in the station app under **Settings → For technicians → Key for other systems**. Enter it in the **Key** field in Home Assistant. Leave the field empty for a station without a password.
4. For a main IoTMeter, select **Whole building**. For a submeter, select **Heat pump**, **Water heater** or **Other appliance** and choose the building's main meter.

Open **IoTMeter** in the sidebar. Use **Add device** to connect another device. Under **Devices → Polling intervals**, set a target of 2–60 seconds per device. The default is 10 seconds. Slower devices may respond later.

## Read the energy history

Select a device in the diagram to see its last 12 hours of power readings. Choose a day, month or year to review energy use. On the main meter, the breakdown shows each submeter, EV charging and the remaining grid import. These values come from Home Assistant's long-term statistics. Gaps or overlapping measurements may prevent an accurate split.

![Energy history with separate shares for the rest of the house, the heat pump and EV charging](screenshots/history.png)

For the Home Assistant Energy dashboard, use one set of lifetime import and export counters in kWh for each grid connection. Add a heat pump as an individual appliance. Its energy is already included in the main meter.

## Manage charging

Select the station's status bubble to see the charging mode, current and up to 20 completed sessions stored by the station. With only an EVSE installed, the panel opens directly on the charger. You can also add a separate EVSE card to a dashboard.

![EVSE detail with charging status, mode controls and energy readings](screenshots/evse.png)

- **Manual mode** does not monitor the building's main breaker. The panel asks you to confirm changes. Set whole amperes from 6 A up to the limit reported by the station. Avoid repeatedly writing mode or current settings to the station's flash memory.
- Without a MID meter, the displayed power is an upper estimate and lifetime energy is unavailable. Vehicle battery level requires a compatible ISO 15118-20 session.
- The PVRouter battery reading requires a connected inverter. Its relay state may be unknown until the first switch. SmartModule is outside the scope of this integration.

## Network and upgrades

- **Connection.** Devices use unencrypted local HTTP on TCP port 8000. Use a trusted network and keep this port private. Keep API keys out of screenshots, logs and issue reports.
- **Discovery.** Allow local UDP broadcasts on ports 48800 and 48801. Container networking, VLANs or client isolation may block discovery. Try manual IPv4 entry for PVRouter or an EVSE that does not respond to discovery.
- **Changed address.** Use **Reconfigure** on the existing entry. Leave the EVSE key blank to retain it. Home Assistant checks device identity before reusing the key. A DHCP reservation helps keep the address stable.
- **Upgrading from Vilmio.** The domain remains `vilmio` and the panel stays at `/vilmio-iotmeter`. Keep your existing entries. For a manual update, back up the old folder outside `custom_components`, replace it, restart Home Assistant and refresh the browser. Preserve `.storage`.
- **Legacy installations.** The separate `iotmeter` and `evse_hlc` integrations have different domains. Record their entity IDs, back up Home Assistant and disable duplicate entries before switching. Check your automations and history. These legacy entries do not migrate automatically.

## Support and development

Hardware checks on 0.9.6 covered two IoTMeters and an EVSE HLC. PVRouter and charging commands were tested with simulators. See the [panel guide](docs/iotmeter-panel.md), [EVSE guide](docs/evse-panel.md) and [test instructions](docs/testing.md) in Czech. [Report an issue](https://github.com/Vilmio/home_assistent/issues) with your Home Assistant version, integration version, device model and firmware.
