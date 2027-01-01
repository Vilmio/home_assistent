"""Check the shared toolbar and per-user themes in an offline HA fixture."""

import argparse

from check_scroll import PAGE
from check_unified import COMPONENT, METERS, SCENARIO, STATION
from playwright.sync_api import sync_playwright

SCRIPT = COMPONENT / "frontend/iotmeter-card.js"
URL = "http://localhost/"
LINKS = "vilmio.iotmeter.v1.test"
PREFERENCES = '{"links":{"router":"none"},"panels":{"router":false}}'
COLORS = """
card => {
  function luminance(css) {
    const values=css.match(/[.0-9]+/g).slice(0,3).map(n=>Number(n)/255);
    const [r,g,b]=values.map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4);
    return .2126*r + .7152*g + .0722*b;
  }
  const bg=luminance(getComputedStyle(card).backgroundColor);
  const fg=luminance(getComputedStyle(card.querySelector("h2")).color);
  return [bg,fg,(Math.max(bg,fg)+.05)/(Math.min(bg,fg)+.05)];
}
"""


def check(browser, width):
    page = browser.new_page(
        locale="cs-CZ",
        color_scheme="light",
        reduced_motion="reduce",
        viewport={"width": width, "height": 760},
        is_mobile=width == 320,
        has_touch=width == 320,
    )
    page.set_default_timeout(3900)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    # Lokalni origin umozni skutecne ulozeni preference i po novem nacteni.
    page.route(
        "**/*",
        lambda route: route.fulfill(content_type="text/html", body=PAGE)
        if route.request.url == URL
        else route.abort(),
    )
    run = page.evaluate
    q = page.locator
    appearance = q("vilmio-iotmeter-card vilmio-appearance select")
    values = STATION[STATION.index("const values=") : STATION.index("const entities=")]
    fixture = METERS.replace("values(", "meterValues(") + values + "const realReadings=null;" + SCENARIO
    fixture += 'base.user={id:"test",is_admin:true};draw();'

    def load(initial=False):
        page.goto(URL)
        if initial:
            run("([key,value])=>localStorage.setItem(key,value)", [LINKS, PREFERENCES])
        if initial:
            page.add_script_tag(path=str(SCRIPT.with_name("appearance.js")), type="module")
        page.add_script_tag(path=str(SCRIPT), type="module")
        page.wait_for_function("() => !!customElements.get('vilmio-iotmeter-panel')")
        page.add_script_tag(content=fixture)
        if not initial:
            # Moduly registrovane v HA mohou dorazit v libovolnem poradi.
            page.add_script_tag(path=str(SCRIPT.with_name("appearance.js")), type="module")
        assert appearance.get_attribute("aria-label") == "Vzhled panelu"
        assert set(appearance.locator("option").evaluate_all("options=>options.map(o=>o.value)")) == {
            "auto",
            "dark",
            "light",
        }

    def expect(setting, effective):
        page.wait_for_function(
            """mode => panel.dataset.theme===mode && panel.card.dataset.theme===mode""", arg=effective
        )
        assert appearance.input_value() == setting
        bg, fg, contrast = q("ha-card").evaluate(COLORS)
        assert (bg < fg) == (effective == "dark") and contrast >= 4.5, (
            width,
            setting,
            effective,
            bg,
            fg,
            contrast,
        )
        for selector in ("ha-card", ".apphead", ".tools", ".scene"):
            assert q(selector).evaluate("e => e.scrollWidth<=e.clientWidth+1"), (width, selector, setting)
        assert run("k=>localStorage.getItem(k)", LINKS) == PREFERENCES
        assert run("calls.length") == 0
        assert not errors, errors

    load(initial=True)
    expect("auto", "light")
    # Menu HA a ovladani karty sdileji jednu listu. Vyber merice muze byt na mobilu pod ni.
    assert run("!panel.shadowRoot.querySelector('header')?.getClientRects().length")
    assert q(".apphead h2").all_inner_texts() == ["IoTMeter"]
    row = q(".apphead").evaluate(
        """header => ['#menu', 'h2', 'vilmio-appearance', '#manage', '#add-device'].map(selector => {
            const box = header.querySelector(selector).getBoundingClientRect();
            return [box.top, box.bottom];
        })"""
    )
    assert max(top for top, _ in row) < min(bottom for _, bottom in row), (width, row)
    run("""() => {
        window.menuEvents = [];
        document.addEventListener('hass-toggle-menu', e => menuEvents.push(e.bubbles && e.composed));
    }""")
    q(".apphead #menu").click()
    assert run("menuEvents") == [True]
    assert run("calls.length") == 0
    assert run("""() => {
        const card = document.createElement('vilmio-iotmeter-card');
        document.body.append(card);
        card.setConfig({});
        card.hass = panel.card._hass;
        const visible = card.shadowRoot.querySelector('#menu')?.getClientRects().length;
        card.remove();
        return !visible;
    }""")
    page.emulate_media(color_scheme="dark")
    expect("auto", "dark")
    # Samotna zmena motivu HA nemusi zmenit ani jednu entitu.
    run("base.themes={darkMode:false};panel.hass={...panel.card._hass,themes:base.themes}")
    expect("auto", "light")
    q("#tab-ev").click()
    appearance.select_option("dark")
    expect("dark", "dark")
    assert q("#tab-ev").get_attribute("aria-selected") == "true"
    page.emulate_media(color_scheme="light")
    run('base.states["sensor.test_power"].state="1650";draw()')
    expect("dark", "dark")
    assert "1,65" in q("vilmio-evse-detail #power").inner_text()
    q("#meter").select_option("garage")
    run("base.themes={darkMode:true};draw()")
    appearance.select_option("light")
    expect("light", "light")
    assert q("#meter").input_value() == "garage"
    appearance.select_option("auto")
    expect("auto", "dark")
    run("base.themes={darkMode:false};draw()")
    expect("auto", "light")
    appearance.select_option("dark")
    expect("dark", "dark")
    load()
    expect("dark", "dark")
    run('base.user={id:"other"};draw()')
    expect("auto", "light")
    appearance.select_option("light")
    run('base.user={id:"test"};draw()')
    expect("dark", "dark")
    run('base.user={id:"other"};base.themes={darkMode:true};draw()')
    expect("light", "light")
    page.add_script_tag(path=str(SCRIPT.with_name("evse-card.js")), type="module")
    page.wait_for_function("() => !!customElements.get('vilmio-evse-card')")
    run("""() => {
        const station = document.createElement('vilmio-evse-card');
        document.body.append(station);
        station.setConfig({device_id:"evse"});
        station.hass = panel.card._hass;
    }""")
    standalone = q("vilmio-evse-card vilmio-appearance select")
    assert standalone.input_value() == "light"
    standalone.select_option("dark")
    assert appearance.input_value() == "dark"
    appearance.select_option("auto")
    assert standalone.input_value() == "auto"
    assert q("vilmio-evse-card").get_attribute("data-theme") == "dark"
    run("""() => {
        Object.defineProperty(window, 'localStorage', {get: () => { throw Error('disabled') }});
    }""")
    appearance.select_option("light")
    assert standalone.input_value() == "light"
    assert q("vilmio-evse-card").get_attribute("data-theme") == "light"
    assert run("calls.length") == 0
    assert not errors, errors
    page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--browser", choices=("chromium", "webkit"), default="chromium")
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = getattr(pw, args.browser).launch()
        for width in (1240, 320):
            check(browser, width)
        browser.close()
    print(
        f"{args.browser} toolbar and themes OK, HA menu, preferences, override, reload, users, zero commands"
    )
