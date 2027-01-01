"""Offline Playwright checks for the IoTMeter panel, card and editor."""

import argparse
from pathlib import Path

from playwright.sync_api import sync_playwright

FRONTEND = Path(__file__).resolve().parents[1] / "custom_components" / "vilmio" / "frontend"
MOCK = """
const panel = document.createElement("vilmio-iotmeter-panel");
document.body.append(panel);
const calls = [];
const details = [];
document.addEventListener("hass-more-info", e => details.push(e.detail.entityId));
const devices = {
  house: {name: "IoTMeter 01234", model: "IoTMeter", name_by_user: "Dům"},
  garage: {name: "IoTMeter 05678", model: "IoTMeter", name_by_user: "Garáž"},
  evse: {name: "EVSE HLC 00000", model: "EVSE HLC"},
  router: {name: "PVRouter 00000", model: "PVRouter"},
};
const units = {power: "W", current: "A", voltage: "V", power_factor: "%"};
function values(powers, currents, energy) {
  const meter = {power: powers.reduce((sum,p) => sum+p), ac_in:"on", relay:"off"};
  for (let i=0; i<3; i++) {
    meter["power_l"+(i+1)] = powers[i];
    meter["current_l"+(i+1)] = currents[i];
    meter["voltage_l"+(i+1)] = [232,230,231][i];
    meter["power_factor_l"+(i+1)] = [99,98,97][i];
  }
  for(const period of ["_today","_yesterday",""]) {
    meter["energy_import"+period] = energy.shift();
    meter["energy_export"+period] = energy.shift();
  }
  return meter;
}
const house = values([1320,1510,-380],[5.75,6.70,-1.70],[8.67,1.21,13.42,3.08,1542.13,862.25]);
const garage = values([-510,-620,260],[-2.22,-2.75,1.16],[2.12,6.73,2.52,9.87,702.19,1453.12]);
function snapshot(changes={}, connected=true) {
  const entities = {}, states = {};
  function add(id, device, state, attributes) {
    entities[id] = {device_id:device, platform:"vilmio"};
    states[id] = {entity_id:id, state:String(state), attributes};
  }
  add("sensor.station", "evse", 14000, {vilmio_role:"power",unit_of_measurement:"W"});
  add("sensor.router", "router", -800, {unit_of_measurement:"W"});
  for(const [device, data] of Object.entries({house, garage:{...garage,...changes}})) {
    for(const [key, state] of Object.entries(data)) {
      const domain = ["ac_in","relay"].includes(key) ? "binary_sensor" : "sensor";
      const id = key==="power_l1" ? "sensor."+device+"_renamed" : domain+"."+device+"_"+key;
      const unit = key.startsWith("energy_") ? "kWh" : units[key.replace(/_l[123]$/, "")];
      add(id, device, state, {iotmeter_role:key, unit_of_measurement:unit});
      entities[id].translation_key = "meter_"+key;
    }
  }
  return {entities, devices, states, connected, language:"cs", callService:async(...a)=>calls.push(a)};
}
panel.hass = snapshot();
"""


def main(path: Path | None) -> None:
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        page = browser.new_page(locale="cs-CZ", reduced_motion="reduce")
        page.set_default_timeout(3000)
        errors = []
        page.on("pageerror", lambda err: errors.append(str(err)))
        page.route("**/*", lambda route: route.abort())
        page.set_content("""<style>body{margin:0;background:#edf1f6}
          :root{--card-background-color:white;--divider-color:#ddd}</style>""")
        for script in ("evse-card.js", "iotmeter-card.js"):
            page.add_script_tag(path=str(FRONTEND / script), type="module")
        page.wait_for_function(
            "() => !!customElements.get('vilmio-evse-card') && !!customElements.get('vilmio-iotmeter-panel')"
        )
        page.add_script_tag(content=MOCK)
        get = page.locator

        def picture(name, width):
            page.set_viewport_size(dict(width=width, height=1050))
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            assert get("ha-card").evaluate("el => el.scrollWidth <= el.clientWidth + 1")
            if path:
                get("ha-card").screenshot(path=path / f"{name}-{width}.png")

        def flow(direction, number=None):
            assert not errors, errors
            assert get(".scene").get_attribute("data-flow") == direction
            if number is not None:
                assert number in get(".net").inner_text()

        assert page.evaluate("Object.fromEntries(customCards.map(c => [c.type,c.name]))") == {
            "vilmio-evse-card": "EVSE",
            "vilmio-iotmeter-card": "IoTMeter",
        }
        picker = get("select#meter")
        assert picker.is_visible()
        assert set(picker.locator("option").all_text_contents()) == {"Dům", "Garáž"}
        picker.select_option("house")
        flow("import", "2,45")
        for width in (960, 768, 375, 320):
            picture("import", width)
        assert "8,67" in get('[data-role="energy_import_today"]').inner_text()
        assert "1,21" in get('[data-role="energy_export_today"]').inner_text()
        assert "Včera" in get('[data-period="yesterday"]').text_content()
        get('.period button[data-period="yesterday"]').click()
        assert "13,42" in get('[data-role="energy_import_yesterday"]').inner_text()
        assert "3,08" in get('[data-role="energy_export_yesterday"]').inner_text()
        get('.period button[data-period="total"]').click()
        assert "862,25" in get('[data-role="energy_export"]').inner_text()
        get('.period button[data-period="today"]').click()
        get('[data-role="power_l1"]').click()
        assert page.evaluate("details.pop()") == "sensor.house_renamed"

        picker.select_option("garage")
        flow("export", "0,87")
        assert "6,73" in get('[data-role="energy_export_today"]').inner_text()
        get('[data-role="power_l1"]').click()
        assert page.evaluate("details.pop()") == "sensor.garage_renamed"
        picture("export", 960)
        picture("export", 375)
        page.evaluate("panel.hass = snapshot({power:0, power_l1:360})")
        assert picker.input_value() == "garage"
        flow("idle", "0")
        for value in ("unknown", "unavailable"):
            page.evaluate("v => {panel.hass = snapshot({power:v})}", value)
            flow("offline")
        page.evaluate("panel.hass = snapshot({}, false)")
        flow("offline")
        assert "0,87" not in get(".net").inner_text()
        picture("offline", 375)

        page.evaluate("""() => {
          panel.remove();
          const card = document.createElement("vilmio-iotmeter-card");
          document.body.append(card);
          card.setConfig({device_id:"garage"});
          card.hass = snapshot();
        }""")
        flow("export", "0,87")
        page.evaluate("""() => {
          const card = document.querySelector("vilmio-iotmeter-card");
          const editor = card.constructor.getConfigElement();
          card.replaceWith(editor);
          editor.setConfig({device_id:"house"});
          editor.hass = snapshot();
          editor.addEventListener("config-changed", e => window.saved=e.detail.config);
        }""")
        get("select").select_option("garage")
        assert page.evaluate("window.saved.device_id") == "garage"
        assert page.evaluate("calls.length") == 0
        assert not errors, errors
        print("IoTMeter OK: 320–960 px, two meters, energy periods, live flow, history, offline, editor")
        browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--screenshots", type=Path)
    output = parser.parse_args().screenshots
    if output:
        output.mkdir(parents=True, exist_ok=True)
    main(output)
