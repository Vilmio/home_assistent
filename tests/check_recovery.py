"""Exercise late sensor roles, offline topology and user preferences in an isolated browser."""

import argparse

from check_intervals import EXTRA
from check_unified import COMPONENT, METERS, SCENARIO, STATION
from playwright.sync_api import sync_playwright


def setup(context, errors, initial=""):
    page = context.new_page()
    page.set_default_timeout(3700)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route(
        "**/*",
        lambda route: route.fulfill(content_type="text/html", body="<!doctype html><body></body>")
        if route.request.url == "http://localhost/"
        else route.abort(),
    )
    page.goto("http://localhost/")
    page.add_script_tag(path=str(COMPONENT / "frontend/iotmeter-card.js"), type="module")
    page.wait_for_function("() => !!customElements.get('vilmio-iotmeter-panel')")
    values = STATION[STATION.index("const values=") : STATION.index("const entities=")]
    page.add_script_tag(
        content=METERS.replace("values(", "meterValues(").replace("panel.hass = snapshot();", "")
        + values
        + "const realReadings=null; const card=panel.card;"
        + SCENARIO.rstrip().removesuffix("draw();")
        + EXTRA.rstrip().removesuffix("draw();")
        + initial
        + "\ndraw();"
    )
    return page


def check_recovery(context, errors):
    page = setup(
        context,
        errors,
        """
      const previous = base.states['sensor.test_power'];
      delete base.states['sensor.test_power'];
      for (const [id,e] of Object.entries(base.entities)){
        if(e.device_id === "garage" && id.startsWith("sensor."))
          base.states[id]={entity_id:id,state:"unavailable",attributes:{}};
      }
      const historyInput=()=>card.$("vilmio-energy-history").input;
      const selection=()=>card.$("vilmio-power-history").input;
    """,
    )
    ev, q = page.evaluate, page.locator
    assert ev("historyInput().incomplete")
    ev("""Object.assign(base.states['number.garage_poll'].attributes,
         {meter_role:'pump',parent_meter:'house',meter_label:'Čerpadlo'});
         draw();""")
    assert not ev("historyInput().incomplete")
    assert ev("historyInput().parts.map(p=>p.id)") == [
        "sensor.garage_energy_import",
        "sensor.test_total_energy",
    ]
    assert ev("card.layout.roots.length") == 1
    ev("""const pf=base.states["sensor.house_power_factor_l1"];
          pf.state="0.99"; delete pf.attributes.unit_of_measurement;
          const limit=base.states['sensor.test_allowed_current'];
          limit.state='16000';limit.attributes.unit_of_measurement='mA'; draw();""")
    assert "99%" in q("[data-role=power_factor_l1]").inner_text()
    q("#tab-ev").click()
    assert "16 A" == q("[data-history=allowed_current] b").inner_text()
    assert q("vilmio-evse-detail #power").inner_text() == "—"
    ev("base.states['sensor.test_power']=previous;draw()")
    assert ev("selection().id") == "sensor.test_power"
    assert q("vilmio-evse-detail #power").inner_text() == "10,95"
    ev('card.setConfig({device_id:"garage"})')
    assert ev("card.tab") == "load" and ev("selection().id") == "sensor.garage_power"
    assert ev("selection().title") == "Příkon · Čerpadlo"
    assert ev("historyInput().exportId") is None
    assert "Spotřeba" in q(".energy .totals").inner_text()
    assert q(".energy [data-role='energy_export_today']").count() == 0
    assert "2,45" in q("#home .net").inner_text()
    q("#tab-meter").click()
    ev("""base.states["sensor.house_power"].attributes.pairing_uncertain=true;draw()""")
    assert ev("historyInput().incomplete") and not ev("!!card.group.ev")
    ev("""delete base.states["sensor.house_power"].attributes.pairing_uncertain;draw()""")
    assert not ev("historyInput().incomplete") and ev("!!card.group.ev")
    assert ev("calls.length+edits.length") == 0
    page.close()


def check_interruption(context, errors):
    page = setup(context, errors)
    ev, q = page.evaluate, page.locator
    ev("""() => { base.callService = async (domain,service,data) => {
         edits.push([domain,service,data]);
         if(edits.length===1) await new Promise(resolve=>window.release=resolve);
         base.states[data.entity_id].state=String(data.value);draw();
      };draw()}""")
    q("#manage").click()
    q(".config-modes button").last.click()
    for i, seconds in enumerate(["15", "20"]):
        q(".cadence input").nth(i).fill(seconds)
    q(".cadence button").click()
    assert q("dialog .close").is_disabled() and q(".config-modes button").first.is_disabled()
    page.keyboard.press("Escape")
    assert q("dialog").is_visible()
    ev("release()")
    q(".cadence output").filter(has_text="Intervaly byly uloženy.").wait_for()
    assert ev("edits") == [
        ["number", "set_value", {"entity_id": "number.house_poll", "value": 15}],
        ["number", "set_value", {"entity_id": "number.garage_poll", "value": 20}],
    ]
    q("dialog .close").click()
    page.close()


def check_selection(context, errors):
    page = setup(context, errors)
    ev = page.evaluate
    ev("""base.states["sensor.house_power"].attributes.paired_evse=[];
        base.states["sensor.garage_power"].attributes.paired_evse=["evse"];draw();""")
    assert ev('card.$("vilmio-power-history").input.id') == "sensor.house_power"
    ev("""base.entities=Object.fromEntries(Object.entries(base.entities).filter(([id,e])=>e.device_id==="evse"));
          draw();
          base.devices={...base.devices,abc:{name:"A",model:"EVSE HLC"}};
          base.entities={...base.entities};
          for(const [id,e] of Object.entries(base.entities)){
            base.entities[id+"2"]={...e,device_id:"abc"};
            base.states[id+"2"]={...base.states[id],entity_id:id+"2"};
          }
          draw();""")
    assert ev("card.group.ev.id") == "evse"
    assert ev("calls.length+edits.length") == 0
    page.close()


def check_assignments(context, errors):
    page = setup(context, errors)
    other = setup(context, errors)
    ev = page.evaluate
    ev("""() => {window.second=document.createElement("vilmio-iotmeter-card");
          second.setConfig({device_id:"house"});card.setConfig({device_id:"garage"});
          document.body.append(second);second.hass=card._hass;
          window.hasEV=c=>c.$('vilmio-energy-history').input.parts.some(p=>p.id==='sensor.test_total_energy');}
    """)
    assert ev("[hasEV(card),hasEV(second)]") == [False, True]
    ev("""card.$("#manage").click();card.$("dialog .fields select").value="garage";
          card.$("dialog .apply").click();draw();second.hass=card._hass;""")
    assert ev("[hasEV(card),hasEV(second)]") == [True, False]
    other.wait_for_function("() => !card.group.ev && card.options.links.evse==='garage'")
    ev("""base.states["sensor.house_power"].attributes.pairing_uncertain=true;draw()""")
    assert ev("hasEV(card) && !card.$('vilmio-energy-history').input.incomplete")
    assert ev("calls.length+edits.length") == 0
    other.close()
    page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--browser", choices=("chromium", "webkit"), default="chromium")
    with sync_playwright() as pw:
        browser = getattr(pw, parser.parse_args().browser).launch()
        context = browser.new_context(locale="cs-CZ", reduced_motion="reduce")
        errors = []
        for check in [check_recovery, check_interruption, check_selection, check_assignments]:
            check(context, errors)
            assert not errors, errors
            print(check.__name__, "OK")
        context.close()
        browser.close()
