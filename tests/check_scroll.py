"""Verify scroll position, keyboard focus and live readings in the unified HA panel."""

import argparse

from check_unified import COMPONENT, METERS, SCENARIO, STATION
from playwright.sync_api import sync_playwright

PAGE = """<!doctype html>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{height:100%;margin:0;overflow:hidden}</style>"""

UPDATE = """
async step => {
  base.states["sensor.house_power"].state = String(1500 + step * 100);
  base.states["sensor.house_renamed"].state = String(370 + step * 100);
  base.states["sensor.test_power"].state = String(3000 + step * 100);
  draw();
  await settled();
  return panel.scrollTop;
}
"""


def check_ranges(page, width):
    """The statistics request must not collapse the panel at the end of the page."""
    page.set_viewport_size({"width": width, "height": 750})
    run = page.evaluate
    q = page.locator
    q("#tab-meter").click()
    run(
        """
        Date.now = () => Date.parse("2026-10-28T15:22:00Z");
        base.config = {time_zone:"Europe/Prague"};
        Object.assign(base.states["sensor.garage_power"].attributes, {meter_role:"pump", parent_meter:"house"});
        window.requests = [];
        base.callWS = params => new Promise(resolve => requests.push({params, resolve}));
        window.respond = () => {
          const {resolve, params} = requests.shift();
          const start = Date.parse(params.start_time);
          resolve(Object.fromEntries(params.statistic_ids.map(k =>
            [k, [{start, change:0}, {start:start+3600000, change:k.includes("export") ? 0 : k.includes("house") ? 6 : 1}]])));
        };
        draw();
        """
    )
    assert run("requests.length") == 1
    run("respond()")
    q("vilmio-energy-history .shares").wait_for(state="visible")
    assert q(".share-row").count() == 3
    history = q("vilmio-energy-history")
    without_shares = history.bounding_box()["height"] - q(".shares").bounding_box()["height"]
    run("panel.scrollTop = panel.scrollHeight")

    def position():
        return run(
            """
            async () => {
              await settled();
              const energy = panel.card.shadowRoot.querySelector("vilmio-energy-history").shadowRoot;
              const y = selector => energy.querySelector(selector).getBoundingClientRect().top;
              return [panel.scrollTop, y(".period"), y(".chart")];
            }
            """
        )

    def unchanged(actual, expected):
        return all(abs(a - b) <= 1 for a, b in zip(actual, expected, strict=True))

    start = position()
    assert start[0] > 100 and start[1] > 0
    for period, columns in (("month", 31), ("year", 12), ("day", 24)):
        button = q(f'[data-range="{period}"]')
        if width == 390:
            button.tap()
        else:
            button.click()
        assert button.get_attribute("aria-pressed") == "true"
        if period != "day":
            assert q("vilmio-energy-history .message").is_visible()
            assert q(".shares").is_hidden()
            waiting = position()
            assert unchanged(waiting[:2], start[:2]), (width, period, start, waiting)
            run("respond()")
        assert run("requests.length") == 0
        assert q("vilmio-energy-history .column").count() == columns
        end = position()
        assert unchanged(end, start), (width, period, start, end)
    # A shorter result must not snap the scroll either. A different device gets its own layout.
    q("vilmio-energy-history #prev").click()
    run("requests.shift().resolve({})")
    assert q(".shares").is_hidden()
    assert unchanged(position()[:2], start[:2])
    q("#tab-ev").click()
    assert history.bounding_box()["height"] <= without_shares + 1


def check(browser, width):
    mobile = width == 390
    page = browser.new_page(
        locale="cs-CZ",
        viewport={"width": width, "height": 580},
        is_mobile=mobile,
        has_touch=mobile,
        reduced_motion="reduce",
    )
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("**/*", lambda route: route.abort())
    page.set_content(PAGE)
    page.add_script_tag(path=str(COMPONENT / "frontend/iotmeter-card.js"), type="module")
    page.wait_for_function("() => !!customElements.get('vilmio-iotmeter-panel')")
    values = STATION[STATION.index("const values=") : STATION.index("const entities=")]
    page.add_script_tag(
        content=METERS.replace("values(", "meterValues(")
        + values
        + "const realReadings=null;"
        + SCENARIO
        + "function settled(){return new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))}"
    )
    assert not errors, errors
    for tab in ("meter", "ev"):
        button = page.locator("#tab-" + tab)
        button.click()
        assert button.get_attribute("aria-selected") == "true"
        page.locator("vilmio-power-history .chart").wait_for(state="visible")
        for fraction in (0.5, 1):
            # Zachovame puvodni odkaz. Nahrazeni tlacitka kopii by skrylo ztratu fokusu.
            original = button.element_handle()
            original.focus()
            start, limit = page.evaluate(
                """
                async fraction => {
                  await settled();
                  const max = panel.scrollHeight - panel.clientHeight;
                  panel.scrollTop = fraction * max;
                  await settled();
                  return [panel.scrollTop, max];
                }""",
                fraction,
            )
            case = (width, tab, fraction)
            assert limit > 100 and abs(start - fraction * limit) <= 1, (case, start, limit)
            for step in (1, 3, 2, 4):
                end = page.evaluate(UPDATE, step)
                assert abs(end - start) <= 1, (case, step, start, end)
                assert original.evaluate(
                    "el => el.isConnected && el.getRootNode().activeElement === el"
                ), case
                assert f"1,{5+step}0" in page.locator(".net").inner_text(), case
                if tab == "meter":
                    assert str(370 + step * 100) in page.locator('[data-role="power_l1"]').inner_text(), case
                else:
                    assert page.locator("vilmio-evse-detail #power").inner_text() == f"3,{step}0", case
                assert not errors, errors
            original.dispose()
    check_ranges(page, width)
    assert not errors, errors
    assert page.evaluate("calls.length") == 0
    page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--browser", choices=("chromium", "webkit"), default="chromium")
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = getattr(pw, args.browser).launch()
        for width in (1240, 390):
            check(browser, width)
        browser.close()
        print(
            f"{args.browser} OK: meter and EVSE, desktop and mobile, scroll, focus, live values, energy periods"
        )
