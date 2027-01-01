"""Render Marketplace previews with deterministic demo readings and no network access."""

import json
from pathlib import Path

from check_scroll import PAGE
from check_unified import COMPONENT, METERS, SCENARIO, STATION
from playwright.sync_api import sync_playwright

OUTPUT = Path(__file__).resolve().parents[1] / "screenshots"
DEMO = """
Date.now = () => Date.parse("2026-10-28T22:30:00Z");
base.config = {time_zone: "UTC"};
base.user = {id: "demo", is_admin: true};
base.language = "en";
base.formatEntityState = e => labels[e.attributes.vilmio_role]?.state?.[e.state] || e.state;
base.entities = Object.fromEntries(Object.entries(base.entities).filter(([,e]) => e.device_id!=="router"));
base.devices.house.name_by_user = "Main house";
base.devices.garage.name_by_user = "Heat pump";
base.devices.evse.name_by_user = "Garage";
Object.assign(base.states['sensor.house_power'].attributes, {meter_role:"main"});
Object.assign(base.states['sensor.garage_power'].attributes, {meter_role:"pump", parent_meter:"house"});
base.states[id("power")].state="6840";
base.states[id("allowed_current")].state="10";
base.states[id("session_energy")].state="17.10";
base.states[id("manual_current")].attributes.max=10;
base.states[id("manual_current")].state="10";
Object.assign(base.states[id("state")].attributes,{offered_current:10, charging_minutes:150});
const pump = [0.8,0.2,0.3,1.3,0.8,0.2,0.6,1.5,1.4,0.4,0.2,0.1,0.4,1.1,1.3,1.2,0.5,0.1,0.9,1.1,0.6,1.4];
const other = [0.4,0.4,0.3,0.3,0.4,0.6,1.8,2.4,1.6,0.9,0.6,0.8,1.3,2.1,0.9,0.6,0.8,1.4,3.8,2.6,0.8,0.6];
const ev = [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,6.84,6.84];
const imported = other.map((v,i)=>+(v+pump[i]+ev[i]).toFixed(2));
const today = imported.reduce((s,n)=>s+n)+4.49;
Object.assign(house,meterValues([3980,2590,2410],[17.33,11.49,10.76],[today,0,21.64,0,3210.79,0]));
Object.assign(garage,meterValues([1420,0,0],[6.18,0,0],[pump.reduce((s,n)=>s+n)+0.71,0,13.2,0,839.44,0]));
for(const [eid,e] of Object.entries(base.entities)) {
 const source={house,garage}[e.device_id];
 if(source) base.states[eid].state=String(source[base.states[eid].attributes.iotmeter_role]);
}
base.callWS=async p=>{
 if(p.type!=="recorder/statistics_during_period") throw Error("Unexpected request");
 const midnight=Date.parse("2026-10-28T00:00:00Z");
 return Object.fromEntries(p.statistic_ids.map(k=>{
  const series=k.includes("export") ? other.map(()=>0) : k.includes("garage") ? pump :
    k.includes("house") ? imported : ev;
  const rows=[0,...series].map((change,i)=>({start:midnight+(i-1)*3600000,change}));
  return [k,rows.filter(r=>r.start>=Date.parse(p.start_time)&&r.start<Date.parse(p.end_time))];
 }));
};
draw();
"""


def render(browser, mobile):
    page = browser.new_page(
        viewport={"width": 390 if mobile else 1240, "height": 1880},
        device_scale_factor=2 if mobile else 1,
        locale="en-US",
        timezone_id="UTC",
        reduced_motion="reduce",
        color_scheme="dark" if not mobile else "light",
    )
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.set_default_timeout(4000)
    page.route(
        "**/*",
        lambda route: route.fulfill(content_type="text/html", body=PAGE)
        if route.request.url == "http://localhost/"
        else route.abort(),
    )
    page.goto("http://localhost/")
    for script in ("appearance.js", "iotmeter-card.js"):
        page.add_script_tag(path=str(COMPONENT / "frontend" / script), type="module")
    page.wait_for_function("() => !!customElements.get('vilmio-iotmeter-panel')")
    labels = json.loads((COMPONENT / "translations/en.json").read_text())["entity"]["sensor"]
    values = STATION[STATION.index("const values=") : STATION.index("const entities=")]
    page.add_script_tag(
        content=METERS.replace("values(", "meterValues(").replace("panel.hass = snapshot();", "")
        + values
        + "const realReadings=null; const labels="
        + json.dumps(labels)
        + ";"
        + SCENARIO.rstrip().removesuffix("draw();")
        + DEMO
    )
    q = page.locator
    assert not errors, errors
    q(".share-row").first.wait_for()
    assert q(".apphead h2").inner_text() == "IoTMeter"
    assert q(".share-row").count() == 3
    assert q("#home .hit.car").count() == q("#home .rotor").count() == 1

    def capture(name, first, last, margin=12, footer=0):
        page.mouse.move(0, 0)
        page.evaluate("panel.scrollTop=0; document.activeElement?.blur()")
        page.evaluate("() => new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))")
        assert not errors and page.evaluate("calls.length") == 0, errors
        bounds = q("ha-card").bounding_box()
        top = max(0, int(q(first).bounding_box()["y"]) - margin)
        end = q(last).bounding_box()
        bottom = round(end["y"] + end["height"] + margin + footer)
        side = 0 if mobile else int(bounds["x"]) - 16
        width = page.viewport_size["width"] - 2 * side
        assert bottom <= page.viewport_size["height"]
        page.screenshot(
            path=OUTPUT / f"{name}.png", clip=dict(x=side, y=top, width=width, height=bottom - top)
        )
        print(name, width, bottom - top, q(".apphead h2").inner_text())

    if mobile:
        capture("mobile", ".apphead", "#detail")
    else:
        capture("overview", ".apphead", "#detail")
        q("vilmio-appearance select").select_option("light")
        capture("history", "vilmio-energy-history", "vilmio-energy-history", 22)
        q("vilmio-appearance select").select_option("dark")
        q("#tab-ev").click()
        capture("evse", "nav[role=tablist]", "vilmio-evse-detail", 4, 15)
    page.close()


if __name__ == "__main__":
    OUTPUT.mkdir(exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        for mobile in (False, True):
            render(browser, mobile)
        browser.close()
