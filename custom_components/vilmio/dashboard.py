"""Shared IoTMeter panel and dashboard cards for all loaded devices."""

import asyncio
from contextlib import suppress
from pathlib import Path

from homeassistant.components import frontend, panel_custom
from homeassistant.components.http import StaticPathConfig
from homeassistant.core import HomeAssistant

from .const import DOMAIN, LOGGER

VERSION = "0.9.7"
PANEL = "vilmio-iotmeter"
SCRIPTS = ("appearance.js", "iotmeter-card.js", "evse-card.js")


async def async_setup_dashboard(hass: HomeAssistant, entry_id: str) -> None:
    """Load assets once per HA process and share their URLs across entries."""
    if "frontend" not in hass.config.components:
        return
    state = hass.data.setdefault(DOMAIN, {})
    async with state.setdefault("dashboard_lock", asyncio.Lock()):
        state.setdefault("dashboard_entries", set()).add(entry_id)
        static = state.setdefault("scripts", set())
        urls = state.setdefault("active_urls", set())
        try:
            for filename in SCRIPTS:
                module = f"/vilmio-static/{filename}"
                # HA keeps static routes until restart, even across entry reloads.
                if filename not in static:
                    path = Path(__file__).parent / "frontend" / filename
                    await hass.http.async_register_static_paths([StaticPathConfig(module, str(path), False)])
                    static.add(filename)
                url = f"{module}?v={VERSION}"
                if url not in urls:
                    frontend.add_extra_js_url(hass, url)
                    urls.add(url)
            if not frontend.async_panel_exists(hass, PANEL):
                await panel_custom.async_register_panel(
                    hass,
                    frontend_url_path=PANEL,
                    webcomponent_name="vilmio-iotmeter-panel",
                    sidebar_title="IoTMeter",
                    sidebar_icon="mdi:meter-electric-outline",
                    module_url=f"/vilmio-static/iotmeter-card.js?v={VERSION}",
                    embed_iframe=False,
                    trust_external=False,
                )
                state["owns_panel"] = True
        except Exception:  # noqa: BLE001
            LOGGER.exception("Could not register the IoTMeter dashboard")


async def async_unload_dashboard(hass: HomeAssistant, entry_id: str) -> None:
    """Remove only our registered panel and modules when the last device unloads."""
    state = hass.data.get(DOMAIN, {})
    if "dashboard_lock" not in state:
        return
    async with state["dashboard_lock"]:
        entries = state["dashboard_entries"]
        entries.discard(entry_id)
        if entries:
            return
        if state.pop("owns_panel", False):
            frontend.async_remove_panel(hass, PANEL, warn_if_unknown=False)
        for url in state.pop("active_urls", ()):
            with suppress(KeyError):
                frontend.remove_extra_js_url(hass, url)
