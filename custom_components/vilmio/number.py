"""Local polling interval for all products and manual charging current for EVSE."""

from typing import override

from homeassistant.components.number import (
    NumberDeviceClass,
    NumberEntity,
    NumberEntityDescription,
    NumberMode,
)
from homeassistant.const import EntityCategory, UnitOfElectricCurrent, UnitOfTime
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .const import CONF_KIND, CONF_POLLING_INTERVAL, DOMAIN, MAX_POLLING_INTERVAL, MIN_POLLING_INTERVAL
from .coordinator import EvseCoordinator, VilmioConfigEntry, polling_interval
from .entity import EvseEntity
from .meter_assignment import meter_assignment
from .vilmio_local.evse_hlc import MIN_CURRENT_A

PARALLEL_UPDATES = 1
INTERVAL = NumberEntityDescription(
    key=CONF_POLLING_INTERVAL,
    translation_key=CONF_POLLING_INTERVAL,
    entity_category=EntityCategory.CONFIG,
    native_unit_of_measurement=UnitOfTime.SECONDS,
    native_min_value=MIN_POLLING_INTERVAL,
    native_max_value=MAX_POLLING_INTERVAL,
    native_step=1,
    mode=NumberMode.BOX,
)
MANUAL_CURRENT = NumberEntityDescription(
    key="manual_current",
    translation_key="manual_current",
    device_class=NumberDeviceClass.CURRENT,
    native_unit_of_measurement=UnitOfElectricCurrent.AMPERE,
    native_min_value=MIN_CURRENT_A,
    native_step=1,
)


async def async_setup_entry(
    hass: HomeAssistant, entry: VilmioConfigEntry, async_add_entities: AddConfigEntryEntitiesCallback
) -> None:
    """Set up configuration of polling and any station-specific controls."""
    entities: list[NumberEntity] = [PollingInterval(entry)]
    if isinstance(entry.runtime_data, EvseCoordinator):
        entities.append(EvseManualCurrent(entry.runtime_data, MANUAL_CURRENT))
    async_add_entities(entities)


class PollingInterval(NumberEntity):
    """HA-only setting, available even when measurement requests fail."""

    _attr_has_entity_name = True
    _attr_should_poll = False
    entity_description = INTERVAL

    def __init__(self, entry: VilmioConfigEntry) -> None:
        self._entry = entry
        self._attr_unique_id = f"{entry.unique_id}_{CONF_POLLING_INTERVAL}"
        self._attr_device_info = DeviceInfo(identifiers={(DOMAIN, str(entry.unique_id))})
        kind = entry.data[CONF_KIND]
        role = "vilmio_role" if kind == "evse" else f"{kind}_role"
        self._role = role

    @override
    async def async_added_to_hass(self) -> None:
        """Publish changes made through the meter's options flow as well."""
        await super().async_added_to_hass()
        if self._entry.data[CONF_KIND] == "iotmeter":
            self.async_on_remove(self._entry.add_update_listener(self._assignment_updated))

    async def _assignment_updated(self, hass: HomeAssistant, entry: VilmioConfigEntry) -> None:
        self.async_write_ha_state()

    @property
    @override
    def extra_state_attributes(self) -> dict[str, str]:
        """Keep the saved hierarchy available when a meter has no readings."""
        attrs = {self._role: CONF_POLLING_INTERVAL}
        if self._entry.data[CONF_KIND] == "iotmeter":
            attrs.update(meter_assignment(self._entry.options))
        return attrs

    @property
    @override
    def native_value(self) -> int:
        """Return the persisted interval or the default for existing devices."""
        return int(polling_interval(self._entry).total_seconds())

    @override
    async def async_set_native_value(self, value: float) -> None:
        """Change only this device's polling cadence, keeping other settings intact."""
        if not MIN_POLLING_INTERVAL <= value <= MAX_POLLING_INTERVAL or int(value) != value:
            raise ServiceValidationError(
                translation_domain=DOMAIN,
                translation_key="invalid_polling_interval",
                translation_placeholders={"min": str(MIN_POLLING_INTERVAL), "max": str(MAX_POLLING_INTERVAL)},
            )
        if value == self.native_value:
            return
        entry = self._entry
        self.hass.config_entries.async_update_entry(
            entry, options={**entry.options, CONF_POLLING_INTERVAL: int(value)}
        )
        coordinator = entry.runtime_data
        coordinator.update_interval = polling_interval(entry)
        self.async_write_ha_state()
        if not entry.pref_disable_polling:
            # Zmena intervalu sama nepreplanuje bezici casovac HA.
            await coordinator.async_refresh()


class EvseManualCurrent(EvseEntity, NumberEntity):
    """Used only in the manual mode."""

    @property
    @override
    def available(self) -> bool:
        """Disable changing the current without a confirmed station limit."""
        status = self.coordinator.data
        return super().available and status.online and status.max_current_a is not None

    @property
    @override
    def native_max_value(self) -> float:
        """HA requires a numeric bound even when the control is unavailable."""
        return self.coordinator.data.max_current_a or MIN_CURRENT_A

    @property
    @override
    def native_value(self) -> int | None:
        """Return the current."""
        return self.coordinator.data.manual_current_a

    @override
    async def async_set_native_value(self, value: float) -> None:
        """Change the current."""
        if not self.available or not MIN_CURRENT_A <= value <= self.native_max_value or int(value) != value:
            raise ServiceValidationError(translation_domain=DOMAIN, translation_key="invalid_manual_current")
        await self._command(self.coordinator.client.set_manual_current(int(value)))
