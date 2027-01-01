"""Store the purpose of each IoTMeter in its Home Assistant entry options."""

from collections.abc import Mapping
from typing import Any

import probatio
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers.selector import (
    SelectSelector,
    SelectSelectorConfig,
    SelectSelectorMode,
    TextSelector,
)

from .const import CONF_KIND, DOMAIN
from .meter_assignment import LABEL, PARENT, ROLE, meter_assignment

ROLES = ("main", "pump", "boiler", "other")


def _parents(hass: HomeAssistant, current: ConfigEntry | None) -> dict[str, str]:
    """Find enabled main meters by HA device ID, never by address or display name."""
    registry = dr.async_get(hass)
    parents = {}
    for entry in hass.config_entries.async_entries(DOMAIN):
        if (
            entry is current
            or entry.disabled_by
            or entry.data.get(CONF_KIND) != "iotmeter"
            or entry.options.get(ROLE, "main") != "main"
            or not entry.unique_id
        ):
            continue
        for device in dr.async_entries_for_config_entry(registry, entry.entry_id):
            if (DOMAIN, entry.unique_id) in device.identifiers and not device.disabled_by:
                parents[device.id] = device.name_by_user or device.name or entry.title
    return parents


def meter_fields(hass: HomeAssistant, current: ConfigEntry | None = None) -> dict:
    """Build matching selectors for discovery, manual setup and later edits."""
    options = meter_assignment(current.options if current else {})
    parents = _parents(hass, current)
    fields = {
        probatio.Required(ROLE, default=options[ROLE]): SelectSelector(
            SelectSelectorConfig(options=list(ROLES), mode=SelectSelectorMode.DROPDOWN, translation_key=ROLE)
        )
    }
    if parents:
        suggested = options[PARENT] if options[PARENT] in parents else None
        fields[probatio.Optional(PARENT, description={"suggested_value": suggested})] = SelectSelector(
            SelectSelectorConfig(
                options=[
                    {"value": key, "label": name} for key, name in sorted(parents.items(), key=lambda p: p[1])
                ],
                mode=SelectSelectorMode.DROPDOWN,
            )
        )
    fields[probatio.Optional(LABEL, description={"suggested_value": options[LABEL]})] = TextSelector()
    return fields


def validate_assignment(
    hass: HomeAssistant, data: Mapping[str, Any], current: ConfigEntry | None = None
) -> tuple[dict[str, str], dict[str, str]]:
    """Enforce a single level of submeters even when two setup dialogs are open."""
    role = data.get(ROLE, "main")
    label = data.get(LABEL, "").strip()
    if role not in ROLES:
        return {}, {ROLE: "invalid_role"}
    if len(label) > 40 or not label.isprintable():
        return {}, {LABEL: "invalid_label"}
    values = {ROLE: role, LABEL: label, PARENT: ""}
    if role == "main":
        return values, {}
    if current:
        # Pred prepojenim hlavniho merice nejdriv presuneme vsechny jeho podruzene merice.
        ids = {
            device.id for device in dr.async_entries_for_config_entry(dr.async_get(hass), current.entry_id)
        }
        if any(
            entry.data.get(CONF_KIND) == "iotmeter" and entry.options.get(PARENT) in ids
            for entry in hass.config_entries.async_entries(DOMAIN)
        ):
            return {}, {ROLE: "has_children"}
    parent = data.get(PARENT)
    if not parent or parent not in _parents(hass, current):
        return {}, {"base": "invalid_parent"}
    values[PARENT] = parent
    return values, {}
