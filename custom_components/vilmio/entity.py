"""Base of all entities."""

from collections.abc import Awaitable
from typing import override

from homeassistant.const import CONF_HOST
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.entity import EntityDescription
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import CONF_SERIAL, DOMAIN
from .coordinator import EvseCoordinator, MeterCoordinator
from .vilmio_local.devices import MODELS
from .vilmio_local.evse_hlc import EvseAuthenticationError, EvseError


class EvseEntity(CoordinatorEntity[EvseCoordinator]):
    """Entity of the station."""

    _attr_has_entity_name = True

    def __init__(self, coordinator: EvseCoordinator, description: EntityDescription) -> None:
        """Initialize the entity."""
        super().__init__(coordinator)
        entry = coordinator.config_entry
        self.entity_description = description
        self._attr_unique_id = f"{entry.unique_id}_{description.key}"
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, str(entry.unique_id))},
            name=entry.title,
            manufacturer="Vilmio",
            model="EVSE HLC",
            serial_number=entry.data[CONF_SERIAL],
            sw_version=coordinator.data.esp_version,
            configuration_url=f"http://{entry.data[CONF_HOST]}:8000",
        )

    @property
    @override
    def extra_state_attributes(self) -> dict[str, str | int | bool]:
        """Expose a stable role plus a small allowlist of non-private session data."""
        key = self.entity_description.key
        fields: dict[str, str | int | bool] = {"vilmio_role": key}
        if key != "state" or not self.coordinator.data.online:
            return fields
        status = self.coordinator.data
        raw = status.raw
        fields["power_measured"] = status.power_measured
        fields["session_measured"] = raw.get("SESSION_MID") == 1
        if status.vehicle_connected:
            protocol = {2: "IEC 61851", 6: "IEC 61851", 5: "ISO 15118-2", 7: "ISO 15118-20"}.get(
                raw.get("EVSE_STATE_EVSE")
            )
            if protocol:
                fields["charging_protocol"] = protocol
            if raw.get("SESSION_ACTIVE") == 1:
                seconds = raw.get("SESSION_CHARGE_S")
                if isinstance(seconds, int) and not isinstance(seconds, bool) and seconds >= 0:
                    fields["charging_minutes"] = seconds // 60
        current = raw.get("EVSE_AMPS_REAL")
        if isinstance(current, int) and not isinstance(current, bool) and 0 <= current <= 255:
            fields["offered_current"] = current
        return fields

    async def _command(self, command: Awaitable[None]) -> None:
        """Send a command and show the new state at once."""
        try:
            await command
        except EvseAuthenticationError as err:
            self.coordinator.config_entry.async_start_reauth(self.hass)
            raise HomeAssistantError(translation_domain=DOMAIN, translation_key="invalid_auth") from err
        except EvseError as err:
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="command_failed",
                translation_placeholders={"error": str(err)},
            ) from err
        await self.coordinator.async_refresh()


class EvseOnlineEntity(EvseEntity):
    """Entity whose value comes from the control unit, so it needs the unit online."""

    @property
    @override
    def available(self) -> bool:
        """Return if the value is known."""
        return super().available and self.coordinator.data.online


class MeterEntity(CoordinatorEntity[MeterCoordinator]):
    """A read-only entity for an IoTMeter or PVRouter."""

    _attr_has_entity_name = True

    def __init__(self, coordinator: MeterCoordinator, description: EntityDescription) -> None:
        super().__init__(coordinator)
        self.entity_description = description
        device = coordinator.device
        self._attr_extra_state_attributes = {f"{device.kind}_role": description.key}
        self._attr_unique_id = f"{device.uid}_{description.key}"
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, device.uid)},
            name=device.title,
            manufacturer="Vilmio",
            model=MODELS[device.kind],
            serial_number=device.serial,
            configuration_url=f"http://{coordinator.host}:8000",
        )
