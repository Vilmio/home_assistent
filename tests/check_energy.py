"""Test the Recorder-backed calendar with deterministic HA data in an offline browser."""

import argparse
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "custom_components/vilmio/frontend/iotmeter-card.js"
MOCK = """
const energy = document.createElement('vilmio-energy-history');
let clock = Date.parse("2026-10-25T21:15:00Z");
Date.now = () => clock;
const calls = [];
const waiting = [];
const events = [];
const hass = {
  user: {id:"test"}, config:{time_zone:"Europe/Prague"},
  callWS: args => new Promise((ok,err)=>{calls.push(args); waiting.push({ok,err})}),
  callService: ()=>{throw Error("No service calls allowed")}
};
function show(id='meter',lang='cs'){
  const ev = id === "ev";
  energy.source = {hass, id, ev, lang, fallback:ev?'session':null, exportId:id==='meter'?'export':null};
}
function rows(n, changes, offset=0){
  const first = Date.parse(calls[n].start_time);
  return changes.map((change,i)=>({start:first + (i+offset)*3600000, change}));
}
const hourValues = [0,.25,.13,.8,.94,.13,null,.5,0,1.3,1,.28,.05,.22,.025,.02,.08,.23,.5,.75,.9,.52];
energy.addEventListener("vilmio-energy-range", e=>events.push(e.detail));
show();
"""


def check(browser):
    page = browser.new_page(locale="cs-CZ", timezone_id="America/New_York")
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.set_default_timeout(3400)
    page.route("**/*", lambda route: route.abort())
    page.set_content("""<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
    <style>body{margin:16px;font-family:Arial,sans-serif}</style>""")
    page.add_script_tag(path=str(SCRIPT), type="module")
    page.wait_for_function("() => !!customElements.get('vilmio-energy-history')")
    page.add_script_tag(content=MOCK)
    run = page.evaluate
    q = page.locator
    assert run("calls.length") == 0
    run("document.body.append(energy);for(let n=0;n<100;n++)show()")
    assert run("calls.length") == 1
    assert run("calls[0]") == {
        "type": "recorder/statistics_during_period",
        "start_time": "2026-10-24T22:00:00.000Z",
        "end_time": "2026-10-25T22:59:59.999Z",
        "statistic_ids": ["meter", "export"],
        "period": "hour",
        "types": ["change"],
        "units": {"energy": "kWh"},
    }
    run(
        "waiting[0].ok({meter:rows(0,[100],-1).concat(rows(0,hourValues),rows(0,[100],25)),export:rows(0,[0,0,0])})"
    )
    assert q(".column").count() == 25
    assert q(".column i").count() == 21
    assert q("#taken bdi").inner_text() == "8,625"
    assert q("#sent bdi").inner_text() == "0"
    assert "21/25" in q("footer").inner_text()
    assert q("#next").is_disabled()
    for size in (320, 375, 500, 680, 820, 1100):
        page.set_viewport_size(dict(width=size, height=440))
        assert run("document.documentElement.scrollWidth <= innerWidth")
    slider = q(".chart")
    slider.press("Home")
    assert "00:00 – 01:00 · 0 kWh" in slider.get_attribute("aria-valuetext")
    for _ in range(6):
        slider.press("ArrowRight")
    assert "Bez záznamu" in slider.get_attribute("aria-valuetext")
    q("#sent").click()
    assert q(".column i").count() == 3
    assert run("calls.length") == 1
    q("#taken").click()
    run("window.col=energy.shadowRoot.querySelector('.column');for(let n=0;n<100;n++)show()")
    assert run("col === energy.shadowRoot.querySelector('.column')")
    q('[data-range="month"]').click()
    assert run("calls[1].period") == "day"
    assert run("events[1].end") == "2026-10-31T23:00:00.000Z"
    run("waiting[1].ok({meter:rows(1,[2.55],24),export:[]})")
    assert q(".column").count() == 31
    assert q("#taken bdi").inner_text() == "2,55"
    assert q("#sent bdi").inner_text() == "—"
    q("#sent").click()
    assert "zatím nejsou" in q(".message").inner_text()
    q("#taken").click()
    q('[data-range="year"]').click()
    assert run("calls[2].period") == "month"
    assert run("calls[2].start_time") == "2025-12-31T23:00:00.000Z"
    run('show("ev","en"); waiting[3].ok({ev:rows(3,[4.897]), session:rows(3,[123])})')
    run("waiting[2].ok({meter:rows(2,[1.08])})")
    assert q(".column").count() == 12
    assert q("#taken bdi").inner_text() == "4.897"
    assert q("#sent").is_hidden()
    assert "Charging history" in q("h3").inner_text()
    assert "Estimated" not in q("footer").inner_text()
    q("#prev").click()
    assert run("calls[4].statistic_ids") == ["ev", "session"]
    run("waiting[4].ok({ev:rows(4,[null]),session:rows(4,[0.625])})")
    assert q("#taken bdi").inner_text() == "0.625"
    assert "Estimated" in q("footer").inner_text()
    q("#date").click()
    assert run("calls.length") == 5
    assert q("#taken bdi").inner_text() == "4.897"
    run("show()")
    assert q("#taken bdi").inner_text() == "1,08"
    run("clock=Date.parse('2027-03-28T15:40:00Z')")
    q('[data-range="day"]').click()
    assert run("calls[5].end_time") == "2027-03-28T21:59:59.999Z"
    run('waiting[5].err(Error("offline"))')
    assert "nejsou dostupné" in q(".message").inner_text()
    q("#retry").click()
    run("waiting[6].ok({meter:rows(6,[.5,0,0])})")
    assert q(".column").count() == 23
    assert q("#taken bdi").inner_text() == "0,5"
    run("clock+=301000; energy.update()")
    assert q(".chart").is_visible()
    run("waiting[7].ok({meter:rows(7,[.5,0,0,1])})")
    assert q("#taken bdi").inner_text() == "1,5"
    run("hass.connected=false;show()")
    assert not q(".chart").is_visible()
    run("hass.connected=true;show(null);energy.remove();show()")
    assert run("calls.length") == 8
    run("document.body.append(energy); energy.remove(); waiting[8].ok({meter:rows(8,[1.1])})")
    run("document.body.append(energy)")
    assert q("#taken bdi").inner_text() == "1,1"
    run("clock=Date.parse('2027-03-28T22:00:00Z'); energy.update()")
    assert run("calls[9].start_time") == "2027-03-28T22:00:00.000Z"
    run("waiting[9].ok({meter:rows(9,[null,null])})")
    assert q("#taken bdi").inner_text() == "—"
    assert not q(".chart").is_visible()
    run("show(null)")
    assert not q("vilmio-energy-history").is_visible()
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
    print("Energy charts OK, day/month/year, DST, fallback, missing bins, navigation, caching, network.")
