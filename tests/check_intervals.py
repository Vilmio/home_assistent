"""Check per-device read intervals, EVSE alone and on-demand session history without network calls."""

import argparse

from check_unified import COMPONENT, METERS, SCENARIO, STATION
from playwright.sync_api import sync_playwright

EXTRA = """
base.entities={...base.entities};base.user={...base.user,is_admin:true};
base.config={time_zone:"Europe/Prague"};
const seen=[], edits=[];
for(const [device,role] of Object.entries({evse:"vilmio_role",house:"iotmeter_role",garage:"iotmeter_role",router:"pvrouter_role"})){
 const name="number."+device+"_poll";
 base.entities[name]={platform:"vilmio",device_id:device};
 base.states[name]={entity_id:name,state:"10",attributes:{[role]:"polling_interval",unit_of_measurement:"s"}};
}
base.callWS=async p=>{
 if(p.type==="recorder/statistics_during_period")return {};
 if(p.type!=="vilmio/evse_sessions")throw Error("unexpected WS");
 seen.push(p.entity_id);
 return {sessions:Array.from({length:7},(_,i)=>({start:i?null:1700000000,duration:3900,wh:2400,measured:!i})),older:false};
};
base.callService=async(d,s,p)=>{
 edits.push([d,s,p]);
 if(p.entity_id==="number.router_poll")throw Error("unavailable");
 base.states[p.entity_id].state=String(p.value);draw();
};
draw();
"""


def check(browser):
    page = browser.new_page(locale="cs-CZ")
    page.set_default_timeout(3700)
    page.route("**/*", lambda route: route.abort())
    page.set_content("<style>body{margin:0}</style>")
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_script_tag(path=str(COMPONENT / "frontend/iotmeter-card.js"), type="module")
    page.wait_for_function("() => !!customElements.get('vilmio-iotmeter-panel')")
    values = STATION[STATION.index("const values=") : STATION.index("const entities=")]
    page.add_script_tag(
        content=METERS.replace("values(", "meterValues(")
        + values
        + "const realReadings=null;"
        + SCENARIO
        + EXTRA
    )
    q = page.locator
    ev = page.evaluate
    q("#manage").click()
    q(".config-modes button").last.click()
    for w in (1100, 390, 320):
        page.set_viewport_size({"width": w, "height": 700})
        assert q("dialog").evaluate("d=>d.scrollWidth<=d.clientWidth+1")
    assert q(".cadence input").count() == 4
    field = q(".cadence label").filter(has_text="Garáž").locator("input")
    assert "2 až 60 sekund" in q(".cadence p").inner_text()
    assert q(".cadence input").evaluate_all(
        'inputs => inputs.every(i => i.min === "2" && i.max === "60" && i.step === "1")'
    )
    for value in ("0", "1", "61", "2.5"):
        field.fill(value)
        q(".cadence button").click()
        assert ev("edits.length") == 0
    field.fill("2")
    ev("draw()")
    assert field.input_value() == "2"
    q(".cadence button").click()
    assert ev("edits") == [["number", "set_value", {"entity_id": "number.garage_poll", "value": 2}]]
    q(".cadence label").filter(has_text="PVRouter").locator("input").fill("5")
    q(".cadence button").click()
    assert "PVRouter" in q(".cadence output.error").inner_text()
    q("dialog .close").click()
    ev(
        """() => {base.entities=Object.fromEntries(Object.entries(base.entities).filter(([id,e])=>e.device_id==='evse'));draw()}"""
    )
    assert q(".apphead h2").inner_text() == "EVSE"
    assert q("[role=tab]").count() == 1
    assert q(".hit.meter,.hit.pv,.hit.load").count() == 0
    assert "14,80" in q("#home .net").inner_text()
    assert ev("seen.length") == 0
    q("vilmio-sessions summary").click()
    q("vilmio-sessions tbody tr").first.wait_for(state="visible")
    assert q("vilmio-sessions tbody tr").count() == 5
    assert ev("seen") == ["sensor.test_state"]
    assert (
        "MID" in q("vilmio-sessions tbody").inner_text()
        and "Odhad" in q("vilmio-sessions tbody").inner_text()
    )
    assert "01:05:00" in q("vilmio-sessions tbody").inner_text()
    q("vilmio-sessions .more").click()
    ev("for(let i=0;i<20;i++)draw()")
    assert q("vilmio-sessions tbody tr").count() == 7 and ev("seen.length") == 1
    q("#manage").click()
    assert q(".cadence input").count() == 1
    q(".cadence input").fill("30")
    q(".cadence button").click()
    assert ev("edits.at(-1)") == ["number", "set_value", {"entity_id": "number.evse_poll", "value": 30}]
    q("dialog .close").click()
    ev('base.user={id:"readonly",is_admin:false};draw()')
    q("#manage").click()
    assert not q(".config-modes").is_visible()
    assert ev("edits.length") == 3
    assert not errors, errors
    print("Device intervals, validation, errors, EVSE alone, session details, reader access OK")
    page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--browser", choices=("chromium", "webkit"), default="chromium")
    with sync_playwright() as pw:
        browser = getattr(pw, parser.parse_args().browser).launch()
        check(browser)
        browser.close()
