from pathlib import Path
import json
from playwright.sync_api import sync_playwright

base = Path(__file__).resolve().parents[1]
mock = (base / "tests/check_card.py").read_text().split('MOCK = """')[1].split('"""')[0]
mock = (
    mock.replace("vilmio-evse-card", "vilmio-evse-detail")
    .replace('card.setConfig({device_id:"station"});', "let readOnly=false;")
    .replace(
        "card.hass={entities",
        "card.source={device:{id:'station',name:'EVSE HLC',ids:Object.fromEntries(Object.keys(values).map(k=>[k,id(k)]))},lang:'cs',readOnly,hass:{entities",
    )
    .replace("calls.push(a)};", "calls.push(a)}};")
)
with sync_playwright() as pw:
    b = pw.chromium.launch()
    p = b.new_page(locale="cs-CZ", reduced_motion="reduce")
    p.set_default_timeout(1200)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.route("**/*", lambda route: route.abort())
    p.set_content("<style>body{font-family:Arial;max-width:1060px;margin:12px auto}</style>")
    p.add_script_tag(path=str(base / "custom_components/vilmio/frontend/iotmeter-card.js"), type="module")
    p.wait_for_function("() => !!customElements.get('vilmio-evse-detail')")
    texts = json.loads((base / "custom_components/vilmio/translations/cs.json").read_text())["entity"][
        "sensor"
    ]
    p.add_script_tag(content="const texts=" + json.dumps(texts) + ";" + mock)
    get = p.locator
    assert not errors, errors
    for mode in ("eco", "fast", "manual", "plan"):
        assert get(f"[data-mode={mode}]").get_attribute("aria-describedby") == "help-" + mode
        assert get("#help-" + mode).is_visible()
        assert len(get("#help-" + mode).inner_text()) > 25
    assert "jistič" in get("#help-manual").inner_text()
    assert get("#status").inner_text() == "Nabíjí"
    assert get("#toggle").inner_text() == "Zastavit nabíjení"
    p.evaluate("show({state:'connected', reason:'meter_off', power:'0'})")
    assert get("#toggle").inner_text() == "Zakázat nabíjení"
    assert not p.evaluate("calls.length")
    p.evaluate("show({})")
    assert get("#power").inner_text() == "10,95"
    assert "68 %" in get("#number").inner_text()
    for w in [1100, 785, 768, 600, 360, 320, 280]:
        p.set_viewport_size(dict(width=w, height=720))
        assert p.evaluate("document.documentElement.scrollWidth<=window.innerWidth"), w

    def clicks(*sels):
        for s in sels:
            get(s).click()

    def confirm(sel):
        clicks(sel)
        assert not p.evaluate("calls.length")
        clicks("#confirm")
        assert not errors, errors
        return p.evaluate("calls.pop()")

    clicks("[data-mode=manual]", "#cancel")
    assert not p.evaluate("calls.length")
    assert confirm("[data-mode=manual]") == [
        "select",
        "select_option",
        {"entity_id": "select.test_mode", "option": "manual"},
    ]
    p.evaluate("show({mode:'manual',vehicle_soc:'unknown'})")
    assert get("#number").inner_text() == "1:23"
    get("#amps").press("ArrowRight")
    assert confirm("#save") == [
        "number",
        "set_value",
        {"entity_id": "number.test_manual_current", "value": 12},
    ]
    assert confirm("#toggle") == ["switch", "turn_off", {"entity_id": "switch.test_charging_allowed"}]
    p.evaluate("show({state:'paused',charging_allowed:'off'})")
    assert confirm("#toggle") == ["switch", "turn_on", {"entity_id": "switch.test_charging_allowed"}]
    p.evaluate("show({})")
    clicks("[data-mode=eco]")
    p.evaluate("show({state:'fault',reason:'rcd',fault:'on'})")
    clicks("#confirm")
    assert get("#error").is_visible()
    assert get("#toggle").is_disabled()
    for script in [
        "show({},false)",
        "show({state:'unavailable'})",
        "show({fault:'unknown'})",
        "show({reason:'off'})",
        "readOnly=true;show({})",
    ]:
        p.evaluate(script)
        assert get("#toggle").is_disabled(), script
        assert get("[data-mode=eco]").is_disabled()
    p.evaluate("readOnly=false;show({})")
    clicks("#toggle")
    p.evaluate("show({},false);show({})")
    clicks("#confirm")
    assert get("#error").is_visible()
    clicks("#toggle")
    p.evaluate("entities[id('charging_allowed')].device_id='other'")
    clicks("#confirm")
    assert get("#error").is_visible()
    assert not p.evaluate("calls.length")
    assert not errors, errors
    print(
        "EVSE detail OK: desktop/mobile, manual, start, stop, stale, invalid device, read-only, offline, SOC, time, fault."
    )
    b.close()
