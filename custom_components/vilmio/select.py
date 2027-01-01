"""Charging mode."""

from typing import override

from homeassistant.components.select import SelectEntity, SelectEntityDescription
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .coordinator import EvseConfigEntry
from .entity import EvseEntity
from .vilmio_local.evse_hlc import ChargeMode

PARALLEL_UPDATES = 1
MODE = SelectEntityDescription(
    key="mode", translation_key="mode", options=[mode.name.lower() for mode in ChargeMode]
)


async def async_setup_entry(
    hass: HomeAssistant, entry: EvseConfigEntry, async_add_entities: AddConfigEntryEntitiesCallback
) -> None:
    """Set up the mode."""
    async_add_entities([EvseMode(entry.runtime_data, MODE)])


class EvseMode(EvseEntity, SelectEntity):
    """How the station chooses the current."""

    @property
    @override
    def current_option(self) -> str | None:
        """Return the mode."""
        mode = self.coordinator.data.mode
        return None if mode is None else mode.name.lower()

    @override
    async def async_select_option(self, option: str) -> None:
        """Change the mode."""
        await self._command(self.coordinator.client.set_mode(ChargeMode[option.upper()]))
