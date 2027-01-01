"""Verify the C2 panel with two independent meters, one EVSE and a PVRouter."""

import argparse
import json
from pathlib import Path

from check_card import COMPONENT, MOCK as STATION
from check_iotmeter_card import MOCK as METERS
from playwright.sync_api import sync_playwright

SCENARIO = """
const base=snapshot();
const logs=[];
const buffered=[];
for (const [k,v] of Object.entries(values)){
 const entity=id(k);
 base.entities[entity]={device_id:"evse",platform:"vilmio"};
 base.states[entity]={entity_id:entity,state:v,attributes:{...attrs[k],vilmio_role:k}};
}
delete base.entities["sensor.station"];
delete base.entities["sensor.router"];
const water={boiler_power:[1260,"W"],boiler_current:[5.45,"A"],boiler_energy_today:[4.56,"kWh"],
   boiler_energy:[1472.36,"kWh"],regulation_power:[1280,"W"],inverter_soc:[76,"%"],ac_in:["on"],relay:["on"]};
for(const [k,[v,u]] of Object.entries(water)){
 const eid="sensor.router_"+k;
 base.entities[eid]={device_id:"router",platform:"vilmio"};
 base.states[eid]={entity_id:eid,state:String(v),attributes:{pvrouter_role:k,unit_of_measurement:u}};
}
base.states['sensor.house_power'].attributes.paired_evse=["evse"];
base.states['sensor.garage_power'].attributes.paired_evse=[];
if(realReadings){
 for (const [eid,e] of Object.entries(base.entities)){
  const device=e.device_id;
  if(!realReadings[device])continue;
  const item=base.states[eid],role=item.attributes.iotmeter_role;
  const [values,paired]=realReadings[device];
  const val=values[role];
  item.state=val===true?"on":val===false?"off":String(val);
  if(role==="power")item.attributes.paired_evse=paired?["evse"]:[];
 }
}
base.user={id:"test"};
base.callApi=async(method,path)=>{
 if(method!=="GET"||!path.startsWith("history/period/"))throw Error("unexpected request");
 const entity_id=new URLSearchParams(path.split("?")[1]).get("filter_entity_id");
 const current=base.states[entity_id];
 logs.push(entity_id);
 if(!current) throw Error("wrong history");
 return [Array.from({length:49},(_,i)=>({entity_id,state:String(Math.round(+current.state*(.55+.18*Math.sin(i/2)+.22*Math.cos(i/6)+(i>36?.25:0)))),
 last_changed:new Date(Date.now()-(48-i)*900000).toISOString(),attributes:{unit_of_measurement:"W"}}))];
};
function draw(){
 panel.hass={...base,states:structuredClone(base.states)};
}
draw();
"""


def test(folder, live=None):
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        page = browser.new_page(locale="cs-CZ", reduced_motion="reduce")
        page.set_default_timeout(3400)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.route(
            "**/*",
            lambda route: route.fulfill(
                content_type="text/html",
                body="<!doctype html><style>body{margin:0;background:#edf2f4}</style>",
            )
            if route.request.url == "http://localhost/"
            else route.abort(),
        )
        page.goto("http://localhost/")
        page.add_script_tag(path=str(COMPONENT / "frontend/iotmeter-card.js"), type="module")
        page.wait_for_function("() => !!customElements.get('vilmio-iotmeter-panel')")
        data = json.loads(live.read_text()) if live else None
        values = STATION[STATION.index("const values=") : STATION.index("const entities=")]
        page.add_script_tag(
            content=METERS.replace("values(", "meterValues(")
            + values
            + "const realReadings="
            + json.dumps(data)
            + ";"
            + SCENARIO
        )
        get = page.locator
        ev = page.evaluate

        def check_scene(solar):
            # Skutecna strecha a horni popisky musi zustat uvnitr viditelne plochy.
            assert get("#home .scene").evaluate(
                """(el, solar) => {
                    const box = s => el.querySelector(s).getBoundingClientRect();
                    const scene = el.getBoundingClientRect();
                    const top = box('path[d^="M210 366"]').top - scene.top;
                    const drawing = box('.drawing');
                    const hit = box('.hit.ev');
                    const center = drawing.top + drawing.height * (262 + 76) / 460;
                    const first = solar ? box('.rays').top > scene.top :
                        top > 0 && top < drawing.width * (scene.width <= 760 ? .10 : .04);
                    return first && Math.abs(center - hit.top - hit.height / 2) < 1 &&
                        [...el.querySelectorAll('.callout')].every(b => b.getBoundingClientRect().top >= scene.top);
                }""",
                solar,
            )

        def pic(name, w=1300):
            page.set_viewport_size(dict(width=w, height=1250))
            page.mouse.move(0, 0)
            page.wait_for_timeout(65)
            assert not errors, errors
            assert get("ha-card").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
            assert get(".scene").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
            if folder:
                get("ha-card").screenshot(path=folder / f"{name}.png")

        assert not errors, errors
        assert get("#meter").input_value() == "house"
        assert get("[role=tab]").count() == 2
        assert get(".drawing image").count() == 0
        assert ev("""() => {
            const svg = panel.card.shadowRoot.querySelector(".drawing");
            const bulb = svg.querySelector(".bulb").parentElement;
            const x = bulb.transform.baseVal.consolidate().matrix.e;
            return x === (210 + 512) / 2 && !!svg.querySelector('path.pulse[d="M443 187H512V243"]');
        }""")
        assert get(".hit.ev").count() == 1
        assert get(".hit.car").count() == 1
        assert get("vilmio-power-history .chart").is_visible()
        assert ev("logs.at(-1)") == "sensor.house_power"
        if data:
            assert ev("Number(base.states['sensor.house_power'].state)") == data["house"][0]["power"]
        for w in (1300, 810, 390, 320):
            pic("meter-" + str(w), w)
            check_scene(False)
        get(".hit.ev").click()
        assert get("#tab-ev").get_attribute("aria-selected") == "true"
        assert ev("logs.at(-1)") == "sensor.test_power"
        assert get("vilmio-evse-detail #toggle").is_enabled()
        pic("evse")
        get("vilmio-evse-detail #toggle").click()
        ev("draw()")
        assert get("vilmio-evse-detail dialog").is_visible()
        get("vilmio-evse-detail #cancel").click()
        assert ev("calls.length") == 0
        ev('base.states["sensor.test_state"].state="unavailable";draw()')
        assert get(".hit.car").count() == 0
        assert get("vilmio-evse-detail #toggle").is_disabled()
        ev('base.states["sensor.test_state"].state="charging";draw()')
        get("#meter").select_option("garage")
        assert get(".hit.ev").count() == 0 and get("#tab-ev").count() == 0
        assert ev("logs.at(-1)") == "sensor.garage_power"
        assert get("#tab-meter").get_attribute("aria-selected") == "true"
        if data:
            assert ev("Number(base.states['sensor.garage_power'].state)") == data["garage"][0]["power"]
        pic("second")
        get("#meter").select_option("house")
        get("#manage").click()
        get("dialog .fields select").last.select_option("house")
        get(".apply").click()
        assert get("[role=tab]").count() == 3
        get(".hit.boiler").click()
        assert ev("logs.at(-1)") == "sensor.router_boiler_power"
        assert "1,26" in get(".summary").inner_text()
        pic("pv")
        check_scene(True)
        pic("pv-mobile", 390)
        check_scene(True)
        get("#tab-pv").press("ArrowRight")
        assert get("#tab-ev").get_attribute("aria-selected") == "true"
        ev('base.language="en";draw()')
        pic("ev-mobile", 390)
        assert not errors, errors
        assert ev("calls.length") == 0
        print(
            "Combined card OK: 2 meters, automatic pairing, no logo, tabs, histories, offline EVSE, PV, zero commands"
        )
        browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--screenshots", type=Path)
    parser.add_argument("--readings", type=Path)
    args = parser.parse_args()
    if args.screenshots:
        args.screenshots.mkdir(exist_ok=True)
    test(args.screenshots, args.readings)
