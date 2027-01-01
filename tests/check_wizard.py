"""Exercise the combined device wizard, meter assignments and house in an offline browser."""

import argparse

from check_unified import COMPONENT, METERS, SCENARIO, STATION
from playwright.sync_api import sync_playwright

API = """
const configPath = "config/config_entries/flow";
const optionsPath = "config/config_entries/options/flow";
const history = base.callApi;
const posts = [], pending = new Set(), saved = [], unexpected = [];
const host = "192.0.2.58";
const garagePower = base.states["sensor.garage_power"];
function power(value) {
  garagePower.state = String(value);
  draw();
}
for (const [id, entry] of Object.entries(base.entities)){
  if(entry.device_id === "router"){
    delete base.entities[id];
    delete base.states[id];
  } else entry.config_entry_id = "entry-" + entry.device_id;
}
for(const [device, suffix] of Object.entries({house:11, garage:12, evse:13}))
  base.devices[device].configuration_url = "http://192.0.2." + suffix + ":8000";
base.user = {id:"test",is_admin:true};
let nextFlow = 0;
base.callApi = async (method, path, body) => {
  if(method === "GET") return history(method, path);
  if(method === "DELETE" && pending.delete(path))return {};
  if(method === "POST"){
    posts.push([path, body]);
    if(path === configPath || path === optionsPath){
      const flow_id = "setup-" + ++nextFlow;
      pending.add(path + "/" + flow_id);
      const opts = [{value:host,label:"IoTMeter 4321 (" + host + ")"}];
      const schema = [{name:"device",selector:{select:{options:opts}}}];
      return {type:"form",flow_id,step_id:path === configPath ? "user" : "init",data_schema:schema};
    }
    if(pending.has(path) && path.startsWith(configPath+"/") && body.device===host){
      return {type:"form",flow_id:path.split("/").pop(),step_id:"confirm",
              description_placeholders:{name:"IoTMeter 4321",host,kind:"iotmeter"}};
    }
    if(pending.has(path) && path.startsWith(optionsPath+"/") && body.meter_role){
      pending.delete(path);
      saved.push(body);
      Object.assign(garagePower.attributes, {parent_meter:""}, body);
      draw();
      return {type:"create_entry",result:true};
    }
  }
  unexpected.push([method,path]);
  throw Error("Unexpected request");
};
power(960);
"""


def check(browser):
    page = browser.new_page(locale="cs-CZ", viewport={"width": 1240, "height": 900})
    page.set_default_timeout(3500)
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.route("**/*", lambda route: route.abort())
    page.set_content('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">')
    page.add_style_tag(content="body,html{margin:0;height:100%}")
    page.add_script_tag(path=str(COMPONENT / "frontend/iotmeter-card.js"), type="module")
    page.wait_for_function("() => !!customElements.get('vilmio-iotmeter-panel')")
    values = STATION[STATION.index("const values=") : STATION.index("const entities=")]
    page.add_script_tag(
        content=METERS.replace("values(", "meterValues(")
        + values
        + "const realReadings=null;"
        + SCENARIO
        + API
    )
    get = page.locator
    ev = page.evaluate

    def action(key, value=None):
        selector = f'[data-w="{key}"]'
        if value is not None:
            selector += f'[data-value="{value}"]'
        get(selector).click()

    def save(role, label=""):
        action("review")
        assert get(".wizard dl").is_visible()
        action("commit")
        get(".wizard .wprimary[data-w=close]").click()
        assert ev("posts.at(-2)") == ["config/config_entries/options/flow", {"handler": "entry-garage"}]
        expected = {"meter_role": role, "meter_label": label}
        if role != "main":
            expected["parent_meter"] = "house"
        assert ev("saved.at(-1)") == expected
        assert ev("pending.size") == 0

    def chart(entity):
        assert get("vilmio-power-history .chart").is_visible()
        assert get("vilmio-power-history").evaluate("el=>el.input.id") == entity
        assert entity in ev("logs")

    def total():
        assert "2,45" in get("#home .net").inner_text()
        assert "2,45" in get("#tab-meter").inner_text()

    # Pridani noveho merice lze zrusit pred potvrzenim. Uz pridana IP se znovu neodesle.
    get("#add-device").click()
    assert get(".wizard .results .wrow").count() == 1
    assert get(".wizard .wrule .wrow").count() == 3
    action("found", "0")
    action("choose", "pump")
    action("review")
    assert ev("posts.at(-1)[1]") == {"device": "192.0.2.58"}
    action("close")
    assert ev("pending.size") == 0
    get(".hit.add").click()
    action("manual")
    get("#address").fill("192.0.2.12")
    action("ip")
    assert "už je" in get(".werror").inner_text()
    assert ev("posts.at(-1)[0]===configPath")
    action("back")
    action("existing", "garage")
    action("choose", "pump")
    assert get("#parent").input_value() == "house"
    assert get("#parent option").count() == 1
    assert get(".wpreview .rotor").is_visible()
    assert "0,96" in get(".wpreview .wactive").inner_text()
    assert ev("saved.length") == 0
    for width in (320, 390, 1240):
        page.set_viewport_size({"width": width, "height": 880})
        assert get(".wizard").evaluate("el=>el.scrollWidth<=el.clientWidth+1")
    save("pump")
    assert get("#tab-load").get_attribute("aria-selected") == "true"
    assert get("#meter").input_value() == "garage"
    assert "Tepelné čerpadlo" in get("#tab-load").inner_text()
    assert get("#home .hit.add").count() == 0
    total()
    chart("sensor.garage_power")
    for value, moving in ((960, True), (0, False), (-100, False), ("unavailable", False), (725, True)):
        ev("power", value)
        animation = get("#home .rotor").evaluate("el=>getComputedStyle(el).animationName")
        assert (animation != "none") == moving
        assert get("#home .sub-load").get_attribute("data-running") == str(moving).lower()
        total()

    # Prepinani zalozek, animace i grafu nesmi ovladat skutecnou stanici.
    get("#home .hit.ev").click()
    chart("sensor.test_power")
    assert "10,95" in get("vilmio-evse-detail #power").inner_text()
    get("#meter").select_option("house")
    chart("sensor.house_power")
    history = get("vilmio-energy-history")
    assert history.evaluate("el=>el.input.parts.map(p=>p.id)") == [
        "sensor.garage_energy_import",
        "sensor.test_total_energy",
    ]
    get("#home .hit.load").click()
    assert history.evaluate("el=>el.input.parts.length") == 0
    chart("sensor.garage_power")
    get("#add-device").click()
    action("existing", "house")
    assert get(".wchoices button:disabled").count() == 3
    assert get('.wchoices [data-value="main"]').is_enabled()
    action("close")
    get("[data-edit-meter]").click()
    action("choose", "boiler")
    save("boiler")
    assert get("#home .sub-load .hot-water").is_visible()
    assert get("#home .rotor").count() == 0

    # Vlastni nazev zustava textem i po opetovnem otevreni pruvodce.
    name = 'Dílna & "A" <img src=x>'
    get("[data-edit-meter]").click()
    action("choose", "other")
    get("#meter-name").fill(name)
    ev("draw()")
    assert get(".wpreview img").count() == 0
    save("other", name)
    assert get("#tab-load .load-name").text_content() == name
    assert get("#home .hit.load").get_attribute("title") == name
    assert get("ha-card img").count() == 0
    get("[data-edit-meter]").click()
    assert get("#meter-name").input_value() == name
    action("choose", "main")
    save("main", name)
    assert get("#tab-load").count() == 0
    get("#meter").select_option("house")
    assert get("#home .hit.ev").is_visible()
    assert history.evaluate("el=>el.input.parts.map(p=>p.id)") == ["sensor.test_total_energy"]
    assert get("#home .hit.add").is_visible()
    ev('base.user={id:"viewer",is_admin:false};draw()')
    assert get("#add-device").is_hidden()
    assert get("#home .hit.add").count() == 0
    assert ev("saved.length") == 4
    assert ev("calls") == []
    assert ev("unexpected") == []
    assert not errors, errors
    page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--browser", choices=("chromium", "webkit"), default="chromium")
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = getattr(pw, args.browser).launch()
        check(browser)
        browser.close()
        print(f"{args.browser} wizard OK: discovery, options, roles, power, charts, EVSE, no commands")
