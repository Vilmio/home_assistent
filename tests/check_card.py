"""Offline desktop/mobile UI checks. All service calls are intercepted locally."""

import argparse
import json
from pathlib import Path

from playwright.sync_api import sync_playwright

COMPONENT = Path(__file__).resolve().parents[1] / "custom_components" / "vilmio"
MOCK = """
const card=document.createElement("vilmio-evse-card");
document.body.appendChild(card);
card.setConfig({device_id:"station"});
window.calls=[];
const values={state:"charging",power:"10950",vehicle_connected:"on",vehicle_soc:"68",allowed_current:"16",
session_energy:"14.8",total_energy:"2385.6",reason:"lim_station",mode:"fast",manual_current:"11",
charging_allowed:"on",fault:"off"};
const kinds={manual_current:"number",mode:"select",charging_allowed:"switch",vehicle_connected:"binary_sensor",fault:"binary_sensor"};
const attrs={state:{charging_minutes:83,charging_protocol:"ISO 15118-20",session_measured:true,power_measured:true,offered_current:16},
power:{unit_of_measurement:"W"},session_energy:{unit_of_measurement:"kWh"},total_energy:{unit_of_measurement:"kWh"},
manual_current:{min:6,max:16},mode:{options:["eco","fast","plan","manual"]}};
const id=k=>(kinds[k]||"sensor")+".test_"+k;
const entities=Object.fromEntries(Object.keys(values).map(k=>[id(k),{device_id:"station",platform:"vilmio"}]));
const devices={station:{name:"EVSE HLC 12345",model:"EVSE HLC"}};
function show(overrides={},connected=true) {
  const states=Object.fromEntries(Object.entries({...values,...overrides}).map(([k,v])=>[id(k),{entity_id:id(k),state:v,
    attributes:{...attrs[k],vilmio_role:k}}]));
  card.hass={entities,devices,states,language:"cs",connected,
    formatEntityState:e=>texts[e.attributes.vilmio_role]?.state[e.state]||e.state,
    callService:async(...a)=>calls.push(a)};
}
show();
"""


def main(path):
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        page = browser.new_page(locale="cs-CZ", reduced_motion="reduce")
        page.set_default_timeout(3000)
        errors = []
        page.on("pageerror", lambda err: errors.append(str(err)))
        page.route("**/*", lambda route: route.abort())
        page.set_content("""<style>body{background:#edf1f6;margin:0;padding:12px}
          vilmio-evse-card{display:block;max-width:920px;margin:auto}</style>""")
        page.add_script_tag(path=str(COMPONENT / "frontend" / "appearance.js"), type="module")
        page.add_script_tag(path=str(COMPONENT / "frontend" / "evse-card.js"))
        texts = json.loads((COMPONENT / "translations" / "cs.json").read_text())["entity"]["sensor"]
        page.add_script_tag(content="const texts=" + json.dumps(texts) + ";" + MOCK)

        def picture(name, width):
            page.set_viewport_size(dict(width=width, height=1000))
            assert page.evaluate("document.documentElement.scrollWidth<=window.innerWidth")
            if path:
                page.locator("ha-card").screenshot(path=path / (name + ".png"))

        def state(script):
            page.evaluate(script)
            assert not errors, errors

        def get(selector):
            return page.locator(selector)

        assert get("#status").inner_text() == "Nabíjím"
        assert get("#number").inner_text() == "68"
        appearance = get("vilmio-appearance select")
        for mode in ("light", "dark"):
            appearance.select_option(mode)
            assert get("vilmio-evse-card").get_attribute("data-theme") == mode
            picture(mode + "-compact", 320)
            assert page.evaluate("calls.length") == 0
        for width in (960, 768, 375, 320):
            picture("charge-" + str(width), width)
        get("[data-mode=manual]").click()
        assert get("dialog").is_visible()
        assert page.evaluate("calls.length") == 0
        get("#cancel").click()
        assert page.evaluate("calls.length") == 0
        get("[data-mode=manual]").click()
        get("#confirm").click()
        assert page.evaluate("calls.pop()") == [
            "select",
            "select_option",
            {"entity_id": "select.test_mode", "option": "manual"},
        ]
        state('show({mode:"manual",vehicle_soc:"unknown"})')
        assert get("#number").inner_text() == "1:23"
        picture("manual", 375)
        get("#amps").press("ArrowRight")
        assert page.evaluate("calls.length") == 0
        get("#save").click()
        get("#confirm").click()
        assert page.evaluate("calls.pop()") == [
            "number",
            "set_value",
            {"entity_id": "number.test_manual_current", "value": 12},
        ]
        get("#toggle").click()
        get("#confirm").click()
        assert page.evaluate("calls.pop()") == [
            "switch",
            "turn_off",
            {"entity_id": "switch.test_charging_allowed"},
        ]
        state('show({state:"paused",charging_allowed:"off"})')
        get("#toggle").click()
        get("#confirm").click()
        assert page.evaluate("calls.pop()")[1] == "turn_on"
        state("show({})")
        get("[data-mode=eco]").click()
        state('show({state:"fault",reason:"rcd",fault:"on"})')
        get("#confirm").click()
        assert page.evaluate("calls.length") == 0
        assert get("#toggle").is_disabled()
        picture("fault", 380)
        # A transient change must invalidate the old prompt even if all readings return.
        paused = "show({state:'paused',mode:'manual',charging_allowed:'off'})"
        for transition in (
            "show({state:'free',vehicle_connected:'off',reason:'no_car',charging_allowed:'off'})",
            "show({state:'fault',reason:'rcd',fault:'on'})",
            "show({reason:'off'})",
            "show({},false)",
            "show({manual_current:'unavailable'})",
        ):
            state(paused)
            get("#toggle").click()
            state(transition + ";" + paused)
            get("#confirm").click()
            assert get("#error").is_visible()
            assert page.evaluate("calls.length") == 0
        state("show({charging_allowed:'off',fault:'unknown'})")
        assert get("#toggle").is_disabled() and get("[data-mode=eco]").is_disabled()
        for bad in ("unavailable", "unknown", "5", "17", "10.5"):
            state(f"show({{manual_current:'{bad}'}})")
            assert get("[data-mode=manual]").is_disabled()
            state(f"show({{charging_allowed:'off',mode:'manual',manual_current:'{bad}'}})")
            assert get("#toggle").is_disabled() and get("#edit").is_hidden()
            state(f"show({{charging_allowed:'on',mode:'manual',manual_current:'{bad}'}})")
            assert get("#toggle").is_enabled()
        state("attrs.manual_current.max=81;show({})")
        assert get("[data-mode=manual]").is_disabled()
        state("attrs.manual_current.max=16;show({})")
        state("attrs.allowed_current={unit_of_measurement:'mA'};show({allowed_current:'16000'})")
        assert get('[data-history="allowed_current"] b').inner_text().strip() == "16 A"
        state("delete attrs.allowed_current;show({})")
        state("""() => {
            const original=card._hass;
            const states={...original.states};
            delete states[id("power")];
            card.hass={...original,states};
            card.hass=original;
            card.addEventListener("hass-more-info",e=>window.opened=e.detail.entityId);
        }""")
        assert "11,0" in get('[data-history="power"]').inner_text()
        get('[data-history="duration"]').click()
        assert page.evaluate("window.opened") == "sensor.test_state"
        state("show({})")
        get("[data-mode=eco]").click()
        state("show({},false);show({})")
        get("#confirm").click()
        assert page.evaluate("calls.length") == 0
        state('show({state:"unavailable",reason:"offline"})')
        assert get("#toggle").is_disabled()
        assert get("#number").inner_text() == ""
        state("show({},false)")
        assert get("#toggle").is_disabled()
        state("show({});card.setConfig({device_id:'station',read_only:true})")
        assert get("#toggle").is_disabled()
        assert page.evaluate("calls.length") == 0
        state(
            "card.setConfig({device_id:'station'});attrs.state={power_measured:false,session_measured:false};show({state:'free',vehicle_connected:'off',reason:'no_car',power:'0',session_energy:'0',allowed_current:'0'})"
        )
        assert get("#status").inner_text() == "Připojte auto"
        assert get("#number").inner_text() == ""
        picture("idle", 960)
        state("""() => {
            const panel=document.createElement("vilmio-evse-panel");
            const base=card._hass;
            const both={...base, entities:{...base.entities},states:{...base.states},devices:{...base.devices,second:{name_by_user:"Garáž",model:"EVSE HLC"}}};
            for(const [id,entry] of Object.entries(base.entities)){
                both.entities[id+"2"]={...entry,device_id:"second"};
                both.states[id+"2"]={...base.states[id],entity_id:id+"2"};
            }
            card.remove();
            document.body.append(panel);
            panel.hass=both;
            window.panel=panel;
            window.both=both;
        }""")
        assert get('select[aria-label="Vybrat stanici"]').is_visible()
        get('select[aria-label="Vybrat stanici"]').select_option("second")
        assert get("#name").inner_text() == "Garáž"
        get("[data-mode=plan]").click()
        get("#confirm").click()
        assert page.evaluate("calls.pop()")[2]["entity_id"] == "select.test_mode2"
        state("""() => {
            const editor=document.createElement("vilmio-evse-editor");
            panel.remove();
            document.body.append(editor);
            editor.setConfig({device_id:"second"});
            editor.hass=both;
            editor.addEventListener("config-changed",e=>window.saved=e.detail.config);
        }""")
        get("input[type=checkbox]").check()
        assert page.evaluate("window.saved") == {"device_id": "second", "read_only": True}
        assert not errors, errors
        print(
            "EVSE card OK: 320–960 px, charging, timer, idle, fault, offline, commands, cancellation, stale state, read only"
        )
        browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--screenshots", type=Path)
    output = parser.parse_args().screenshots
    if output:
        output.mkdir(parents=True, exist_ok=True)
    main(output)
