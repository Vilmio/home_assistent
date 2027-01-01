"""Sensors of the station."""

from collections.abc import Callable
from dataclasses import dataclass
from typing import override

from homeassistant.components.sensor import (
    SensorDeviceClass,
    SensorEntity,
    SensorEntityDescription,
    SensorStateClass,
)
from homeassistant.const import PERCENTAGE, UnitOfElectricCurrent, UnitOfEnergy, UnitOfPower
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .coordinator import MeterCoordinator, VilmioConfigEntry
from .entity import EvseEntity, EvseOnlineEntity, MeterEntity
from .meter_assignment import meter_assignment
from .vilmio_local.evse_hlc import StationState, StationStatus

PARALLEL_UPDATES = 0

# Kody z ESP32_APP/backend/explain.py. Novy neznamy kod nema hodnotu.
REASONS = [
    "offline",
    "rcd",
    "off",
    "module",
    "fault",
    "no_car",
    "restarting",
    "recovery",
    "stopped",
    "ocpp_auth",
    "ocpp_stopped",
    "ocpp_off",
    "auth",
    "car_target",
    "watchdog",
    "rs485_conflict",
    "autosave",
    "meter_wait",
    "meter_zero",
    "meter_off",
    "meter_lost",
    "switching",
    "starting",
    "ocpp_zero",
    "home_low",
    "no_source",
    "hdo_wait",
    "lim_hdo",
    "no_data",
    "plan_wait",
    "plan_done",
    "eco_wait",
    "grid_wait",
    "manual_zero",
    "below_min",
    "car_paused",
    "ending",
    "car_wait",
    "lim_cable",
    "lim_meter",
    "lim_ocpp",
    "lim_manual",
    "lim_car",
    "lim_station",
    "lim_no_data",
    "lim_eco",
    "lim_grid",
    "charging",
]


@dataclass(frozen=True, kw_only=True)
class EvseSensorDescription(SensorEntityDescription):
    """Sensor and where its value is."""

    value_fn: Callable[[StationStatus], int | str | None]


SENSORS = (
    EvseSensorDescription(
        key="state",
        translation_key="state",
        device_class=SensorDeviceClass.ENUM,
        options=[state.name.lower() for state in StationState],
        value_fn=lambda s: None if s.state is None else s.state.name.lower(),
    ),
    EvseSensorDescription(
        key="power",
        translation_key="power",
        device_class=SensorDeviceClass.POWER,
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement=UnitOfPower.WATT,
        value_fn=lambda s: s.power_w,
    ),
    EvseSensorDescription(
        key="allowed_current",
        translation_key="allowed_current",
        device_class=SensorDeviceClass.CURRENT,
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement=UnitOfElectricCurrent.AMPERE,
        value_fn=lambda s: s.allowed_current_a,
    ),
    EvseSensorDescription(
        key="session_energy",
        translation_key="session_energy",
        device_class=SensorDeviceClass.ENERGY,
        state_class=SensorStateClass.TOTAL_INCREASING,
        native_unit_of_measurement=UnitOfEnergy.WATT_HOUR,
        suggested_unit_of_measurement=UnitOfEnergy.KILO_WATT_HOUR,
        suggested_display_precision=1,
        value_fn=lambda s: s.session_energy_wh,
    ),
    EvseSensorDescription(
        key="total_energy",
        translation_key="total_energy",
        device_class=SensorDeviceClass.ENERGY,
        state_class=SensorStateClass.TOTAL_INCREASING,
        native_unit_of_measurement=UnitOfEnergy.WATT_HOUR,
        suggested_unit_of_measurement=UnitOfEnergy.KILO_WATT_HOUR,
        suggested_display_precision=1,
        value_fn=lambda s: s.total_energy_wh,
    ),
    EvseSensorDescription(
        key="vehicle_soc",
        translation_key="vehicle_soc",
        device_class=SensorDeviceClass.BATTERY,
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement=PERCENTAGE,
        value_fn=lambda s: s.vehicle_soc,
    ),
)
REASON = EvseSensorDescription(
    key="reason",
    translation_key="reason",
    device_class=SensorDeviceClass.ENUM,
    options=REASONS,
    value_fn=lambda s: s.reason if s.reason in REASONS else None,
)


async def async_setup_entry(
    hass: HomeAssistant, entry: VilmioConfigEntry, async_add_entities: AddConfigEntryEntitiesCallback
) -> None:
    """Set up the sensors."""
    if isinstance(coordinator := entry.runtime_data, MeterCoordinator):
        async_add_entities(
            MeterSensor(coordinator, _description(key, fields[0]))
            for key, fields in coordinator.model.SENSORS.items()
        )
        return
    async_add_entities(
        [
            *(EvseSensor(entry.runtime_data, description) for description in SENSORS),
            EvseReasonSensor(entry.runtime_data, REASON),
        ]
    )


class EvseSensor(EvseOnlineEntity, SensorEntity):
    """Value from the control unit."""

    entity_description: EvseSensorDescription

    @property
    @override
    def native_value(self) -> int | str | None:
        """Return the value."""
        return self.entity_description.value_fn(self.coordinator.data)


class EvseReasonSensor(EvseEntity, SensorEntity):
    """Why the station does or does not charge; also tells that the control unit is offline."""

    entity_description: EvseSensorDescription

    @property
    @override
    def native_value(self) -> int | str | None:
        """Return the code."""
        return self.entity_description.value_fn(self.coordinator.data)


def _description(key: str, unit: str) -> SensorEntityDescription:
    device_class = {
        "W": SensorDeviceClass.POWER,
        "V": SensorDeviceClass.VOLTAGE,
        "A": SensorDeviceClass.CURRENT,
        "kWh": SensorDeviceClass.ENERGY,
        "%": SensorDeviceClass.BATTERY if key == "inverter_soc" else SensorDeviceClass.POWER_FACTOR,
    }[unit]
    state_class = SensorStateClass.MEASUREMENT
    if unit == "kWh":
        state_class = None if key.endswith("_yesterday") else SensorStateClass.TOTAL_INCREASING
    return SensorEntityDescription(
        key=key,
        translation_key=f"meter_{key}",
        device_class=device_class,
        native_unit_of_measurement=unit,
        state_class=state_class,
    )


class MeterSensor(MeterEntity, SensorEntity):
    """One numerical register or derived measurement."""

    @property
    @override
    def extra_state_attributes(self) -> dict:
        attrs = dict(self._attr_extra_state_attributes)
        if self.entity_description.key == "power" and self.coordinator.device.kind == "iotmeter":
            attrs["paired_evse"], attrs["pairing_uncertain"] = self.coordinator.station_links()
            attrs.update(meter_assignment(self.coordinator.config_entry.options))
        return attrs

    @property
    @override
    def native_value(self) -> int | float | None:
        return (self.coordinator.data or {}).get(self.entity_description.key)
