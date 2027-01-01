"""On-demand completed EVSE sessions for the authenticated HA frontend."""

from dataclasses import asdict
from typing import Any

import probatio
from homeassistant.auth.permissions.const import POLICY_READ
from homeassistant.components import websocket_api
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers import entity_registry as er

from .const import CONF_KIND, DOMAIN
from .coordinator import EvseCoordinator
from .vilmio_local.evse_hlc import EvseError


@callback
def async_setup_sessions(hass: HomeAssistant) -> None:
    """Register once across devices, including config entry reloads."""
    if websocket_api.DOMAIN not in hass.config.components:
        return
    data = hass.data.setdefault(DOMAIN, {})
    if not data.get("sessions_registered"):
        websocket_api.async_register_command(hass, _ws_sessions)
        data["sessions_registered"] = True


@websocket_api.websocket_command(
    {
        probatio.Required("type"): f"{DOMAIN}/evse_sessions",
        probatio.Required("entity_id"): cv.entity_id,
    }
)
@websocket_api.async_response
async def _ws_sessions(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Only resolve a permitted state sensor of a configured, loaded station."""
    user, entity_id, request_id = connection.user, msg["entity_id"], msg["id"]
    if (
        user is None
        or not user.is_active
        or not (user.is_admin or user.permissions.check_entity(entity_id, POLICY_READ))
    ):
        connection.send_error(request_id, websocket_api.ERR_UNAUTHORIZED, "Not authorized")
        return

    entity = er.async_get(hass).async_get(entity_id)
    if (
        not entity
        or entity.platform != DOMAIN
        or entity.disabled_by
        or not entity.config_entry_id
        or not (entry := hass.config_entries.async_get_entry(entity.config_entry_id))
        or entry.domain != DOMAIN
        or entry.state is not ConfigEntryState.LOADED
        or entry.data.get(CONF_KIND) != "evse"
        or entity.unique_id != f"{entry.unique_id}_state"
        or not isinstance(entry.runtime_data, EvseCoordinator)
    ):
        connection.send_error(request_id, websocket_api.ERR_NOT_FOUND, "Station not found")
        return

    try:
        history = await entry.runtime_data.client.get_sessions()
    except EvseError:
        connection.send_error(request_id, websocket_api.ERR_HOME_ASSISTANT_ERROR, "History unavailable")
        return
    connection.send_result(
        request_id,
        {"sessions": [asdict(row) for row in history.sessions], "older": history.older},
    )
