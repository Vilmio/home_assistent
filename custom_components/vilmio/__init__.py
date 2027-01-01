"""Vilmio local energy devices."""

from homeassistant.const import CONF_API_KEY, CONF_HOST, Platform
from homeassistant.core import HomeAssistant
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .const import CONF_KIND, CONF_POLLING_INTERVAL, CONF_SERIAL, MIN_POLLING_INTERVAL
from .coordinator import EvseCoordinator, MeterCoordinator, VilmioConfigEntry
from .dashboard import async_setup_dashboard, async_unload_dashboard
from .sessions import async_setup_sessions
from .vilmio_local.evse_hlc import EvseClient

READINGS = [Platform.BINARY_SENSOR, Platform.SENSOR, Platform.NUMBER]
STATION = [*READINGS, Platform.SELECT, Platform.SWITCH]


async def async_setup_entry(hass: HomeAssistant, entry: VilmioConfigEntry) -> bool:
    """Load exactly the platforms supported by this device."""
    # Zachovame ostatni volby a prevedeme drive podporovany sekundovy interval.
    seconds = entry.options.get(CONF_POLLING_INTERVAL)
    if isinstance(seconds, int) and not isinstance(seconds, bool) and seconds == 1:
        hass.config_entries.async_update_entry(
            entry, options={**entry.options, CONF_POLLING_INTERVAL: MIN_POLLING_INTERVAL}
        )
    if entry.data[CONF_KIND] == "evse":
        async_setup_sessions(hass)
        client = EvseClient(
            entry.data[CONF_HOST],
            async_get_clientsession(hass),
            entry.data.get(CONF_API_KEY),
            expected_id=entry.data[CONF_SERIAL],
        )
        coordinator = EvseCoordinator(hass, entry, client)
        platforms = STATION
    else:
        coordinator = MeterCoordinator(hass, entry)
        platforms = READINGS
    if entry.data[CONF_KIND] == "iotmeter":
        # A cold start with a missing submeter must still expose its saved
        # assignment. The coordinator marks readings unavailable and retries.
        await coordinator.async_refresh()
    else:
        await coordinator.async_config_entry_first_refresh()
    entry.runtime_data = coordinator
    await hass.config_entries.async_forward_entry_setups(entry, platforms)
    await async_setup_dashboard(hass, entry.entry_id)
    if entry.data[CONF_KIND] == "iotmeter":
        entry.async_on_unload(entry.add_update_listener(_async_assignment_updated))
    return True


async def _async_assignment_updated(hass: HomeAssistant, entry: VilmioConfigEntry) -> None:
    """Expose the changed assignment immediately without a new device request."""
    entry.runtime_data.async_update_listeners()


async def async_unload_entry(hass: HomeAssistant, entry: VilmioConfigEntry) -> bool:
    """Unload only this product."""
    platforms = STATION if entry.data[CONF_KIND] == "evse" else READINGS
    if not await hass.config_entries.async_unload_platforms(entry, platforms):
        return False
    await async_unload_dashboard(hass, entry.entry_id)
    return True
