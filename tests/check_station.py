"""Check the house, station status and navigation using only offline HA fixtures."""

import argparse

from check_scroll import PAGE
from check_theme import LINKS, PREFERENCES, SCRIPT, URL
from check_unified import METERS, SCENARIO, STATION
from playwright.sync_api import sync_playwright

SETUP = """
Object.assign(base.states['sensor.garage_power'].attributes, {meter_role:'pump',parent_meter:'house'});
base.states['sensor.garage_power'].state='1020';
base.states['sensor.house_power'].state='5610';
base.user={id:'test',is_admin:true};
function station(state,plugged,power,reason){
    for(const [role,value] of Object.entries({state,vehicle_connected:plugged,power,reason})){
        base.states[id(role)].state=value;
    }
    draw();
}
const registry=base.entities;
function devicesOnly(...ids){
    base.entities=Object.fromEntries(Object.entries(registry).filter(([,e])=>ids.includes(e.device_id)));
    draw();
}
station('charging','on','3450','lim_station');
"""

FITS = """
button => {
    const area=button.closest('.scene').getBoundingClientRect();
    const box=button.getBoundingClientRect();
    // Measure real content, not the decorative speech-bubble pointer.
    return box.width>0 && box.height>0 && box.left>=area.left-1 && box.right<=area.right+1 &&
      box.top>=area.top-1 && box.bottom<=area.bottom+1 && [...button.children].every(child=>{
        const inner=child.getBoundingClientRect();
        return inner.left>=box.left-1 && inner.right<=box.right+1;
      });
}
"""


def check(browser, width):
    page = browser.new_page(
        locale="cs-CZ",
        reduced_motion="reduce",
        viewport={"width": width, "height": 720},
        is_mobile=width < 500,
        has_touch=width < 500,
    )
    page.set_default_timeout(3900)
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.route(
        "**/*",
        lambda route: route.fulfill(content_type="text/html", body=PAGE)
        if route.request.url == URL
        else route.abort(),
    )
    page.goto(URL)
    run = page.evaluate
    q = page.locator
    run("([k,v])=>localStorage.setItem(k,v)", [LINKS, PREFERENCES])
    for script in (SCRIPT.with_name("appearance.js"), SCRIPT):
        page.add_script_tag(path=str(script), type="module")
    page.wait_for_function("() => !!customElements.get('vilmio-iotmeter-panel')")
    values = STATION[STATION.index("const values=") : STATION.index("const entities=")]
    page.add_script_tag(
        content=METERS.replace("values(", "meterValues(")
        + values
        + "const realReadings=null;"
        + SCENARIO
        + SETUP
    )
    tag = q("#home .energy-tag")
    scene = q("#home .scene")
    assert q("#home .rotor").count() == 1
    assert q("#home .wallbox").count() == 1
    assert q("#home .meter-face path").first.evaluate("p=>getComputedStyle(p).stroke") == "rgb(246, 123, 50)"

    def expect(status, text, car, *, solo=False):
        assert scene.get_attribute("data-station") == status, (width, status)
        assert q("#home .scene.solo-v2").count() == int(solo)
        assert text in tag.inner_text() and tag.evaluate(FITS), (width, status, tag.inner_text())
        assert q("#home .car-body").count() == int(car)
        if solo:
            assert bool(q("#home .pulse").count()) == (status == "charging")
        else:
            assert q("#home .hit.car").count() == int(car)
            assert q('#home .pulse[d^="M523 296"]').count() == int(status == "charging")
        for selector in ("ha-card", "#home .scene"):
            assert q(selector).evaluate("e=>e.scrollWidth<=e.clientWidth+1"), (width, status, selector)
        assert run("calls.length") == 0
        assert not errors, errors

    for theme in ("light", "dark"):
        q("vilmio-appearance select").select_option(theme)
        assert q("vilmio-iotmeter-card").get_attribute("data-theme") == theme
        expect("charging", "Nabíjí", True)
        assert "Stanice" in tag.inner_text()
        # A routine power update must preserve the keyboard target and scroll position.
        original = tag.element_handle()
        original.focus()
        position = run("panel.scrollTop")
        run("base.states[id('power')].state='3300';draw()")
        assert original.evaluate("e=>e.isConnected && e.getRootNode().activeElement===e")
        assert abs(run("panel.scrollTop") - position) <= 1
        original.dispose()
        tag.click()
        assert q("#tab-ev").get_attribute("aria-selected") == "true"
        assert "3,30" in q("vilmio-evse-detail #power").inner_text()
        run("station('connected','on','0','car_wait')")
        expect("connected", "Připojeno", True)
        run("station('unavailable','unavailable','unavailable','offline')")
        expect("offline", "Offline", False)
        assert q("vilmio-evse-detail #toggle").is_disabled()
        run("station('ready','off','0','car_wait')")
        expect("ready", "Připravena", False)
        run("base.language='en';station('charging','on','3450','lim_station')")
        expect("charging", "Charging", True)
        assert "Station" in tag.inner_text()
        run("base.language='cs';draw()")
        q("#home .hit.load").click()
        assert q("#meter").input_value() == "garage"
        q("#tab-meter").click()
        assert q("#meter").input_value() == "house"

    # C: the clickable boiler reading and the EVSE status must coexist on the same house.
    heater = q('#home .heater-watts[data-tab="pv"]')
    for solar in (False, True):
        q("#manage").click()
        q("dialog .fields label").filter(has_text="PVRouter").locator("select").select_option("house")
        q("dialog .roof input").set_checked(solar)
        q("dialog .apply").click()
        assert q("#home .rays").count() == int(solar)
        assert q("#home .rotor").count() == 1
        assert q("[role=tab]:visible").count() == 4
        expect("charging", "Nabíjí", True)
        assert "1,26" in heater.inner_text() and heater.evaluate(FITS)
        heater.click()
        assert q("#tab-pv").get_attribute("aria-selected") == "true"
        assert "1,26" in q(".summary").inner_text()
        tag.click()
        assert q("#tab-ev").get_attribute("aria-selected") == "true"
        run("base.states['sensor.router_boiler_power'].state='0';draw()")
        assert "0,00" in heater.inner_text() and scene.get_attribute("data-heat") == "false"
        run("base.states['sensor.router_boiler_power'].state='1260';draw()")
        assert scene.get_attribute("data-heat") == "true"
    run("base.language='en';station('unavailable','unavailable','unavailable','offline')")
    expect("offline", "Offline", False)
    assert "1.26" in heater.inner_text()
    heater.click()
    assert "Water heating" in q(".summary").inner_text()

    # E2: a station alone has no meter readings, roof or redundant row of tabs.
    run("devicesOnly('evse');station('charging','on','3450','lim_station')")
    expect("charging", "Charging", True, solo=True)
    assert q(".apphead h2").inner_text() == "EVSE"
    assert q("#home .meter-face,#home .rotor,#home .bulb,#home .cells,#home .heater-watts").count() == 0
    assert q("#home .wallbox").count() == 1
    assert q("nav[role=tablist]").is_hidden()
    assert q("vilmio-evse-detail #toggle").is_enabled()
    assert "14.80" in q("#home .net").inner_text()
    run("base.language='cs';station('connected','on','0','car_wait')")
    expect("connected", "Připojeno", True, solo=True)
    assert "14,80" in q("#home .net").inner_text()
    run("station('free','off','0','no_car')")
    expect("ready", "Připravena", False, solo=True)
    assert q("#home .net").is_hidden()
    run("station('unavailable','unavailable','unavailable','offline')")
    expect("offline", "Offline", False, solo=True)
    assert q("vilmio-evse-detail #toggle").is_disabled()
    run("devicesOnly('evse','house');station('charging','on','3450','lim_station')")
    expect("charging", "Nabíjí", True)
    assert q("[role=tab]:visible").count() == 2
    assert q("#home .meter-face").is_visible()
    assert run("calls.length") == 0
    assert not errors, errors
    page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--browser", choices=("chromium", "webkit"), default="chromium")
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = getattr(pw, args.browser).launch()
        for width in (1240, 390, 320):
            check(browser, width)
        browser.close()
    print(
        f"{args.browser} station OK, four states, themes, meters, PVRouter, single EVSE, focus, zero commands"
    )
