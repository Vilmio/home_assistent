"""Exercise household energy shares against aligned hourly statistics in an offline browser."""

import argparse
import re
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "custom_components/vilmio/frontend/iotmeter-card.js"
MOCK = """
const energy = document.createElement('vilmio-energy-history');
Date.now = () => Date.parse('2026-10-28T16:30:00Z');
const calls = [];
const waiting = [];
const hass = {
  user: {id:'test'}, config:{time_zone:'Europe/Prague'}, connected:true,
  callWS: args => new Promise(resolve => {calls.push(args); waiting.push(resolve)}),
  callService: () => {throw Error('No service calls allowed')}
};
const label = 'Tepelné čerpadlo';
const custom = '<img src=x onerror=window.bad=1> Čerpadlo';
function show(name=label) {
  energy.source = {
    hass, id:'meter', exportId:'export', lang:'cs',
    parts:name ? [{id:'pump',name}, {id:'evse',name:'EVSE',fallback:'session'}] : []
  };
}
function reply(rows, baseline=true) {
  const offset = energy.start;
  // Large values immediately before the range must never affect its totals.
  if (baseline) rows = [[-1,123,45,20,99,3], ...rows];
  const keys = ['meter','pump','evse','session','export'];
  const data = Object.fromEntries(keys.map(key=>[key, []]));
  for (const [at,...values] of rows) {
    const start = typeof at === 'number' ? offset+at*3600000 : Date.parse(at);
    values.forEach((change,i)=>{
      if(change!==null) data[keys[i]].push({start,end:start+3600000,change});
    });
  }
  waiting.shift()(data);
}
show();
document.body.append(energy);
"""


def value(text, unit):
    match = re.search(r"([-−]?\d+(?:[,.]\d+)?)\s*" + unit, text)
    assert match, text
    return float(match[1].replace(",", ".").replace("−", "-"))


def check(browser):
    page = browser.new_page(locale="cs-CZ", timezone_id="America/New_York", has_touch=True)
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
    shares = q(".shares")
    note = q(".share-note")

    def complete(data, baseline=True):
        assert run("waiting.length") == 1
        request = run("calls.at(-1)")
        assert request["type"] == "recorder/statistics_during_period"
        assert request["period"] == "hour"
        assert request["types"] == ["change"]
        assert request["units"] == {"energy": "kWh"}
        assert sorted(request["statistic_ids"]) == ["evse", "export", "meter", "pump", "session"]
        assert run("Date.parse(calls.at(-1).start_time)===energy.start-3600000")
        run("([rows,baseline]) => reply(rows,baseline)", [data, baseline])
        assert not errors, errors

    def split(energy, percentages, pump="Tepelné čerpadlo"):
        assert shares.is_visible()
        rows = q(".share-row").all_inner_texts()
        assert len(rows) == 3 and pump in rows[1] and "EVSE" in rows[2], rows
        assert "domu" in rows[0], rows
        assert value(q(".share-total").inner_text(), "kWh") == sum(energy)
        assert [value(row, "kWh") for row in rows] == energy, rows
        assert [value(row, "%") for row in rows] == percentages, rows

    def total(amount):
        assert float(q("#taken bdi").inner_text().replace(",", ".")) == amount

    def valid_numbers():
        text = shares.inner_text()
        assert not re.search(r"NaN|Infinity|[-−]\s*\d+(?:[,.]\d+)?\s*(kWh|%)", text), text

    assert run("calls.length") == 1
    # Celkovy odber 10 kWh zahrnuje obe vetve. Relacni citac nesmi zdvojit MID.
    normal = [[0, 4, 1, 1, 7, 0], [1, 6, 2, 1, 8, 1]]
    complete(normal)
    total(10)
    split([5, 3, 2], [50, 30, 20])
    page.set_viewport_size({"width": 390, "height": 700})
    q(".column").nth(0).tap()
    split([2, 1, 1], [50, 25, 25])
    q(".share-reset").tap()
    split([5, 3, 2], [50, 30, 20])
    q(".column").nth(3).tap()
    assert q(".share-total").inner_text() == "—"
    q(".share-reset").tap()
    page.set_viewport_size({"width": 1050, "height": 760})
    run("for(let i=0;i<100;i++)show()")
    assert run("calls.length") == 1
    q("#sent").click()
    assert not shares.is_visible()
    q("#taken").click()
    split([5, 3, 2], [50, 30, 20])
    assert run("calls.length") == 1

    # Pouze prvni hodina je spolecna, i kdyz relacni citac pokryva obe hodiny.
    q("#prev").click()
    complete([[0, 4, 1, 1, 7, 0], [1, 6, 2, None, 1, 0]])
    total(10)
    split([2, 1, 1], [50, 25, 25])
    assert note.is_visible() and "1 z 2" in note.inner_text()

    q("#prev").click()
    complete([[0, 10, 3, None, 2, 0]])
    split([5, 3, 2], [50, 30, 20])
    assert "odhad" in note.inner_text()
    q("#prev").click()
    complete([[0, 10, 8, 5, 1, 0]])
    total(10)
    assert note.is_visible() and "víc energie" in note.inner_text()
    assert "—" in q(".share-row").first.inner_text()
    valid_numbers()
    q("#prev").click()
    complete([[0, 0, 0, 0, 0, 0]])
    total(0)
    valid_numbers()
    # Chybejici data nelze vykladat jako nulovou spotrebu.
    q("#prev").click()
    complete([[0, 8, 2, None, None, 0], [1, 2, None, 2, 2, 0]])
    total(10)
    assert note.is_visible() and "hodina" in note.inner_text()
    assert q(".share-total").inner_text() == "—"
    valid_numbers()

    # After an outage, Recorder can roll two hours into the next change.
    q("#prev").click()
    complete([[0, 1, 0, 0, 0, 0], [1, 5, None, 0, 0, 0], [2, 5, 5, 0, 0, 0]])
    total(11)
    split([1, 0, 0], [100, 0, 0])
    assert "1 z 3" in note.inner_text()
    run("energy.inspect(2)")
    assert "mezeře" in note.inner_text() and "%" not in shares.inner_text()
    assert q(".column").nth(2).locator(".incomplete").count() == 1

    # A missing baseline or missing main interval also rules out attribution.
    q("#prev").click()
    complete([[0, 7, 2, 0, 0, 0], [1, 4, 1, 1, 0, 0]], baseline=False)
    total(11)
    split([2, 1, 1], [50, 25, 25])
    run("energy.inspect(0)")
    assert "mezeře" in note.inner_text() and "%" not in shares.inner_text()
    q("#prev").click()
    complete([[0, None, 1, 0, 0, 0], [1, 4, 1, 1, 0, 0]])
    total(4)
    assert "mezeře" in note.inner_text() and "%" not in shares.inner_text()

    # Cesky rijen ma den s 25 hodinami. Obe mistni 02:00 se zapocitaji prave jednou.
    q('[data-range="month"]').click()
    assert run("calls.at(-1).start_time") == "2026-09-30T21:00:00.000Z"
    assert run("calls.at(-1).end_time") == "2026-10-31T22:59:59.999Z"
    complete(
        [
            ["2026-10-24T20:00:00Z", 0, 0, 0, 0, 0],
            ["2026-10-24T21:00:00Z", 1, 0, 0, 0, 0],
            ["2026-10-24T22:00:00Z", 2, 1, 0, 1, 0],
            ["2026-10-24T23:00:00Z", 0, 0, 0, 0, 0],
            ["2026-10-25T00:00:00Z", 3, 1, 1, 1, 0],
            ["2026-10-25T01:00:00Z", 2, 0, 1, 1, 0],
            ["2026-10-25T21:00:00Z", 0, 0, 0, 0, 0],
            ["2026-10-25T22:00:00Z", 1, 0, 0, 1, 0],
            ["2026-10-25T23:00:00Z", 1, 1, 0, 1, 0],
        ]
    )
    total(10)
    split([5, 3, 2], [50, 30, 20])
    assert q(".column").count() == 31
    assert run("energy.values.slice(23,26)") == [1, 8, 1]

    # Hranice mesice je v casovem pasmu HA, nikoliv v pasmu klienta.
    q('[data-range="year"]').click()
    complete(
        [
            ["2026-01-31T21:00:00Z", 0, 0, 0, 0, 0],
            ["2026-01-31T22:00:00Z", 4, 1, 1, 0, 0],
            ["2026-01-31T23:00:00Z", 2, 1, 0, 0, 0],
            ["2026-02-01T03:00:00Z", 0, 0, 0, 0, 0],
            ["2026-02-01T04:00:00Z", 4, 1, 1, 0, 0],
        ]
    )
    total(10)
    split([5, 3, 2], [50, 30, 20])
    assert q(".column").count() == 12
    assert run("energy.values.slice(0,3)") == [4, 6, None]

    run("show(custom)")
    if run("waiting.length"):
        complete(normal)
    split([5, 3, 2], [50, 30, 20], run("custom"))
    assert not run("window.bad") and q(".shares img").count() == 0
    for width in (320, 375, 500, 720, 1050):
        page.set_viewport_size(dict(width=width, height=480))
        assert run("document.documentElement.scrollWidth <= innerWidth")
        assert shares.evaluate("element=>element.scrollWidth <= element.clientWidth + 1")
    # Imports in a later hour cannot justify earlier charging during zero import.
    for period in ("month", "year"):
        q(f'[data-range="{period}"]').click()
        if not run("waiting.length"):
            q("#prev").click()
        complete([[0, 0, 0, 5, 0, 0], [1, 10, 0, 0, 0, 0]])
        total(10)
        assert q(".column").first.locator(".incomplete").count() == 1
        for index in ("null", "0"):
            run(f"energy.inspect({index})")
            assert "víc energie" in note.inner_text() and "%" not in shares.inner_text()
            assert "—" in q(".share-row").first.inner_text()
            assert "5,00 kWh" in q(".share-row").last.inner_text()

    # Unknown meter assignments suppress shares until metadata is available.
    run("energy.source = {...energy.input, incomplete:true}")
    assert run("calls.at(-1).statistic_ids") == ["meter", "export"]
    run("reply([[0, 10, 3, 2, 0, 0]])")
    total(10)
    assert not shares.is_visible() and q(".incomplete-note").is_visible()
    run("energy.source = {...energy.input, incomplete:false}")
    assert shares.is_visible() and not q(".incomplete-note").is_visible()
    run("show(null)")
    if run("waiting.length"):
        run("reply([[0, 10, 3, 2, 0, 0]])")
    assert not shares.is_visible()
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
    print("Energy shares OK, aligned hours, MID fallback, overdraw, zero, DST, layout, cache.")
