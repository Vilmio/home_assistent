"""Polling of Vilmio devices."""

import asyncio
from datetime import timedelta
from time import monotonic
from typing import override

from homeassistant.config_entries import ConfigEntry, ConfigEntryState
from homeassistant.const import CONF_HOST
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ConfigEntryAuthFailed
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed

from .const import (
    CONF_KIND,
    CONF_POLLING_INTERVAL,
    CONF_SERIAL,
    DEFAULT_POLLING_INTERVAL,
    DOMAIN,
    LOGGER,
    MAX_POLLING_INTERVAL,
    MIN_POLLING_INTERVAL,
)
from .vilmio_local import Device, DeviceError, iotmeter, pvrouter, read_meter
from .vilmio_local.devices import paired_stations
from .vilmio_local.evse_hlc import EvseAuthenticationError, EvseClient, EvseError, StationStatus

type EvseConfigEntry = ConfigEntry[EvseCoordinator]


def polling_interval(entry: ConfigEntry) -> timedelta:
    """Read the interval in seconds, including for entries predating this option."""
    seconds = entry.options.get(CONF_POLLING_INTERVAL)
    if (
        not isinstance(seconds, int)
        or isinstance(seconds, bool)
        or not MIN_POLLING_INTERVAL <= seconds <= MAX_POLLING_INTERVAL
    ):
        seconds = DEFAULT_POLLING_INTERVAL
    return timedelta(seconds=seconds)


class EvseCoordinator(DataUpdateCoordinator[StationStatus]):
    """Reads all data of one station at once."""

    config_entry: EvseConfigEntry

    def __init__(self, hass: HomeAssistant, entry: EvseConfigEntry, client: EvseClient) -> None:
        """Initialize the coordinator."""
        super().__init__(
            hass, LOGGER, config_entry=entry, name=DOMAIN, update_interval=polling_interval(entry)
        )
        self.client = client

    @override
    async def _async_update_data(self) -> StationStatus:
        """Read the station."""
        try:
            return await self.client.get_status()
        except EvseAuthenticationError as err:
            raise ConfigEntryAuthFailed(translation_domain=DOMAIN, translation_key="invalid_auth") from err
        except EvseError as err:
            raise UpdateFailed(
                translation_domain=DOMAIN,
                translation_key="cannot_connect",
                translation_placeholders={"error": str(err)},
            ) from err


type VilmioConfigEntry = ConfigEntry[EvseCoordinator | MeterCoordinator]
type Readings = dict[str, int | float | bool | None]

LINK_REFRESH_SECONDS = 300
LINK_TTL_SECONDS = 2 * LINK_REFRESH_SECONDS
LINK_RETRY_SECONDS = 60


class MeterCoordinator(DataUpdateCoordinator[Readings]):
    """Read all IoTMeter or PVRouter registers with one request per interval."""

    def __init__(self, hass: HomeAssistant, entry: VilmioConfigEntry) -> None:
        super().__init__(
            hass,
            LOGGER,
            config_entry=entry,
            name=DOMAIN,
            update_interval=polling_interval(entry),
            always_update=entry.data[CONF_KIND] == "iotmeter",
        )
        self.device = Device(entry.data[CONF_KIND], entry.data[CONF_SERIAL])
        self._read_lock = asyncio.Lock()
        self._next_links = 0.0
        self._links_expire = 0.0
        self._paired: set[str] = set()
        self.host = entry.data[CONF_HOST]
        self.session = async_get_clientsession(hass)
        self.model = iotmeter if self.device.kind == "iotmeter" else pvrouter

    @override
    async def _async_update_data(self) -> Readings:
        # Zmena intervalu se muze potkat s probihajicim ctenim.
        async with self._read_lock:
            return await self._read()

    async def _read(self) -> Readings:
        try:
            readings = await read_meter(self.session, self.host, self.device)
            if self.device.kind == "iotmeter" and monotonic() >= self._next_links:
                # Stary firmware nema evseConfig. Chyba nesmi vyradit mereni.
                self._next_links = monotonic() + LINK_REFRESH_SECONDS
                try:
                    self._paired = await paired_stations(self.session, self.host)
                except DeviceError:
                    if self._paired and monotonic() < self._links_expire:
                        self._next_links = monotonic() + LINK_RETRY_SECONDS
                else:
                    self._links_expire = monotonic() + LINK_TTL_SECONDS
            return readings
        except DeviceError as err:
            raise UpdateFailed(translation_domain=DOMAIN, translation_key="meter_read") from err

    def station_links(self) -> tuple[list[str], bool]:
        """Resolve paired IDs for display, flagging expired or ambiguous links."""
        if not self._paired:
            return [], False
        if monotonic() >= self._links_expire:
            return [], True
        registry = dr.async_get(self.hass)
        candidates: dict[str, list[ConfigEntry]] = {}
        for entry in self.hass.config_entries.async_entries(DOMAIN):
            if (
                entry.data.get(CONF_KIND) == "evse"
                and entry.data.get(CONF_HOST) in self._paired
                and entry.unique_id
                and not entry.disabled_by
            ):
                candidates.setdefault(entry.data[CONF_HOST], []).append(entry)
        result = []
        uncertain = False
        for entries in candidates.values():
            if len(entries) > 1:
                # The EVSE client verifies the serial before each reading.
                # Never choose between two entries by registry order or IP alone.
                entries = [
                    item
                    for item in entries
                    if item.state is ConfigEntryState.LOADED and item.runtime_data.last_update_success
                ]
                if len(entries) != 1:
                    uncertain = True
                    continue
            station = entries[0]
            for device in dr.async_entries_for_config_entry(registry, station.entry_id):
                if (DOMAIN, station.unique_id) in device.identifiers and not device.disabled_by:
                    result.append(device.id)
        return sorted(result), uncertain
