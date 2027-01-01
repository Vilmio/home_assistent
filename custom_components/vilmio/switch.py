"""Stopping and allowing the charging."""

from typing import Any, override

from homeassistant.components.switch import SwitchEntity, SwitchEntityDescription
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .coordinator import EvseConfigEntry
from .entity import EvseOnlineEntity

PARALLEL_UPDATES = 1
CHARGING = SwitchEntityDescription(key="charging_allowed", translation_key="charging_allowed")


async def async_setup_entry(
    hass: HomeAssistant, entry: EvseConfigEntry, async_add_entities: AddConfigEntryEntitiesCallback
) -> None:
    """Set up the switch."""
    async_add_entities([EvseChargingAllowed(entry.runtime_data, CHARGING)])


class EvseChargingAllowed(EvseOnlineEntity, SwitchEntity):
    """Off = stopped by the user."""

    @property
    @override
    def is_on(self) -> bool | None:
        """Return if charging is allowed."""
        return self.coordinator.data.charging_allowed

    @override
    async def async_turn_on(self, **kwargs: Any) -> None:
        """Allow charging."""
        await self._command(self.coordinator.client.set_charging_allowed(True))

    @override
    async def async_turn_off(self, **kwargs: Any) -> None:
        """Stop charging."""
        await self._command(self.coordinator.client.set_charging_allowed(False))
