"""Binary sensors of the station."""

from collections.abc import Callable
from dataclasses import dataclass
from typing import override

from homeassistant.components.binary_sensor import (
    BinarySensorDeviceClass,
    BinarySensorEntity,
    BinarySensorEntityDescription,
)
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .coordinator import MeterCoordinator, VilmioConfigEntry
from .entity import EvseOnlineEntity, MeterEntity
from .vilmio_local.evse_hlc import StationState, StationStatus

PARALLEL_UPDATES = 0
FAULTS = ("fault", "module", "rcd", "recovery")


@dataclass(frozen=True, kw_only=True)
class EvseBinarySensorDescription(BinarySensorEntityDescription):
    """Binary sensor and where its value is."""

    value_fn: Callable[[StationStatus], bool | None]


SENSORS = (
    EvseBinarySensorDescription(
        key="vehicle_connected",
        translation_key="vehicle_connected",
        device_class=BinarySensorDeviceClass.PLUG,
        value_fn=lambda s: s.vehicle_connected,
    ),
    EvseBinarySensorDescription(
        key="fault",
        device_class=BinarySensorDeviceClass.PROBLEM,
        value_fn=lambda s: s.state is StationState.FAULT
        or (None if s.reason is None else s.reason in FAULTS),
    ),
)


async def async_setup_entry(
    hass: HomeAssistant, entry: VilmioConfigEntry, async_add_entities: AddConfigEntryEntitiesCallback
) -> None:
    """Set up the binary sensors."""
    if isinstance(coordinator := entry.runtime_data, MeterCoordinator):
        async_add_entities(
            MeterBinarySensor(
                coordinator, BinarySensorEntityDescription(key=key, translation_key=f"meter_{key}")
            )
            for key in coordinator.model.BINARY_SENSORS
        )
        return
    async_add_entities(EvseBinarySensor(entry.runtime_data, description) for description in SENSORS)


class EvseBinarySensor(EvseOnlineEntity, BinarySensorEntity):
    """Yes or no from the station."""

    entity_description: EvseBinarySensorDescription

    @property
    @override
    def is_on(self) -> bool | None:
        """Return the value."""
        return self.entity_description.value_fn(self.coordinator.data)


class MeterBinarySensor(MeterEntity, BinarySensorEntity):
    """A read-only contact, with unknown state until reported by the firmware."""

    @property
    @override
    def is_on(self) -> bool | None:
        value = (self.coordinator.data or {}).get(self.entity_description.key)
        return value if isinstance(value, bool) else None
