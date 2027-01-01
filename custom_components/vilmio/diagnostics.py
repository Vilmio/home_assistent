"""Data for a problem report, without the key and without anything about the user, car or network."""

from typing import Any

from homeassistant.core import HomeAssistant

from .coordinator import MeterCoordinator, VilmioConfigEntry


async def async_get_config_entry_diagnostics(hass: HomeAssistant, entry: VilmioConfigEntry) -> dict[str, Any]:
    """Return chosen values only: a new firmware may add something private to the raw data."""
    if isinstance(coordinator := entry.runtime_data, MeterCoordinator):
        return {
            "model": coordinator.device.kind,
            "last_update_success": coordinator.last_update_success,
            "missing_fields": sorted(k for k, v in (coordinator.data or {}).items() if v is None),
        }
    status = entry.runtime_data.data
    return {
        "last_update_success": entry.runtime_data.last_update_success,
        "esp_version": status.esp_version,
        "stm32_version": status.stm32_version,
        "online": status.online,
        "state": None if status.state is None else status.state.name,
        "reason": status.reason,
        "reason_value": status.reason_value,
        "mode": None if status.mode is None else status.mode.name,
        "power_measured": status.power_measured,
        "allowed_current_a": status.allowed_current_a,
        "charging_allowed": status.charging_allowed,
    }
