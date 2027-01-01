from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(locale="cs-CZ")
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route("**/*", lambda route: route.abort())
    page.set_content("""<!doctype html><html><body style="font-family:Arial,sans-serif"></body></html>""")
    page.add_script_tag(
        path=str(Path(__file__).resolve().parents[1] / "custom_components/vilmio/frontend/iotmeter-card.js"),
        type="module",
    )
    page.wait_for_function("() => !!customElements.get('vilmio-power-history')")
    page.add_script_tag(
        content="""
        const chart=document.createElement("vilmio-power-history");
        const rows={a:{state:"-1.534",attributes:{unit_of_measurement:"kW"}},b:{state:"425",attributes:{unit_of_measurement:"W"}},c:{state:"unknown",attributes:{}},d:{state:"unavailable",attributes:{}}};
        const calls=[],edits=[];
        const hass = {states:rows,callApi:(m,u)=>{calls.push([m,u]);return new Promise((ok,err)=>edits.push({ok,err}))}};
        function setSeries(id){chart.source={hass,id,title:"Výkon "+id,lang:"cs"}}
        function series(id,powers,unit="W"){
          return [powers.map((state,i)=>({entity_id:id,state:String(state),last_changed:new Date(Date.now()-(12-2*i)*3600000).toISOString(),attributes:{unit_of_measurement:unit}}))]
        }
        setSeries("a");
    """
    )
    ev = page.evaluate
    assert ev("calls.length") == 0
    ev('document.body.append(chart); setSeries("a"); setSeries("b"); setSeries("b")')
    assert ev("calls.length") == 2
    assert ev(
        'calls[0][0]=="GET" && calls[0][1].includes("history/period/") && calls[0][1].includes("filter_entity_id=a")'
    )
    ev(
        'edits[1].ok(series("b",[0,0,"unknown",12,"unavailable",425])); edits[0].ok(series("a",[-2,-0.5,0,.8,.2,-1.534],"kW"))'
    )
    assert ev("chart.latest") == 425
    assert ev('chart.shadowRoot.querySelector(".line").getAttribute("d").match(/M/g).length') == 3
    for size in (320, 375, 780, 1050):
        page.set_viewport_size(dict(width=size, height=300))
        assert ev("document.documentElement.scrollWidth<=innerWidth")
    slider = page.locator("[role=slider]")
    slider.press("Home")
    assert "0 W" in slider.get_attribute("aria-valuetext")
    slider.press("End")
    assert "425 W" in slider.get_attribute("aria-valuetext")
    ev('setSeries("a")')
    assert ev("calls.length") == 2
    assert ev("chart.latest") == -1534
    assert "-1,534 kW" in slider.get_attribute("aria-valuetext")
    ev('setSeries("c"); edits[2].ok([])')
    assert page.locator("output").is_visible()
    assert not slider.is_visible()
    ev('setSeries("d"); edits[3].err(new Error("network"))')
    assert "není dostupná" in page.locator("output").inner_text()
    ev('setSeries("a"); hass.connected=false; setSeries("a")')
    assert not slider.is_visible()
    ev('hass.connected=true;setSeries(null);chart.remove();setSeries("a")')
    assert ev("calls.length") == 4
    ev('setSeries("b"); document.body.append(chart); edits[4].ok(series("b",[500,425]))')
    assert slider.is_visible()
    ev("chart.current.time -= 300001; chart.update()")
    assert slider.is_visible()
    ev('edits[5].ok(series("b",[321,400]))')
    assert ev("chart.current.data[0][1]") == 321
    assert ev("""
      () => {
        const points=Array.from({length:43200},(_,i)=>[i*1000,i===900?null:i===2011?43000:i===12?-870:400]);
        const out=chart.constructor.compact(points);
        return out.length<=2900 && out[0]===points[0] && out.at(-1)===points.at(-1)
         && [12,900,2011].every(i=>out.includes(points[i]))
         && out.every(([x],i)=>!i || x>out[i-1][0]);
      }""")
    # The first and last units can even match while intermediate readings use kW.
    assert ev('calls.every(([,url])=>!url.includes("minimal_response"))')
    ev("""
      chart.current.time -= 300001;
      chart.update();
      const mixed=series("b",[2000,2.2,2.1,2.0,2100,425]);
      for (const i of [1,2,3]) mixed[0][i].attributes.unit_of_measurement="kW";
      delete mixed[0][2].attributes;
      edits[6].ok(mixed);
    """)
    assert ev("chart.samples.map(point=>point[1])") == [2000, 2200, None, 2000, 2100, 425]
    assert not errors, errors
    print(
        "history OK, stale response, cache, units, gaps, negative power, mobile, keyboard, errors, disconnect"
    )
    browser.close()
