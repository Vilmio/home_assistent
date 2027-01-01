"""Data of the station."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass, field
from enum import IntEnum
from typing import Any

MIN_CURRENT_A = 6
MAX_CURRENT_A = 80  # ESP32_APP/backend/config.py: BAL_EVSE_MAX_A
CTRL_STOP = 1 << 0
CTRL_MASK = 0x7F
# Bity 1 a 2 registru 1004 jsou jednorazovy test a reset RCD. Nikdy je neopakovat.
CTRL_KEEP = CTRL_MASK & ~(CTRL_STOP | 1 << 1 | 1 << 2)
VEHICLE_PLUGGED = (2, 3, 4)
PROTOCOL_ISO15118_20 = 4


class ChargeMode(IntEnum):
    """How the station chooses the current (setting CHARGE_MODE)."""

    ECO = 0
    FAST = 1
    MANUAL = 2
    PLAN = 3


class StationState(IntEnum):
    """State of the station (EVSE_EVSE_STATE_EXT)."""

    FREE = 0
    CONNECTED = 1
    AUTHORIZATION = 2
    READY = 3
    CHARGING = 4
    PAUSED = 5
    STOPPING = 6
    FAULT = 7


def _number(data: Mapping[str, Any], key: str) -> int | None:
    value = data.get(key)
    return value if isinstance(value, int) and not isinstance(value, bool) else None


def _nonnegative(data: Mapping[str, Any], key: str) -> int | None:
    value = _number(data, key)
    return value if value is not None and value >= 0 else None


@dataclass(frozen=True, kw_only=True)
class StationInfo:
    """Identity of the station, readable without the key."""

    station_id: str


@dataclass(frozen=True, kw_only=True)
class StationStatus:
    """One reading of the station. None = the station does not know the value now."""

    online: bool
    """The control unit answers. Without it only the reason and the settings are known."""
    state: StationState | None
    reason: str | None
    """Why the station does or does not charge, a code such as "eco_wait"."""
    reason_value: int | None
    power_w: int | None
    power_measured: bool
    """False = no meter, the power is only the highest possible one for the current offered to the car."""
    allowed_current_a: int | None
    session_energy_wh: int | None
    total_energy_wh: int | None
    vehicle_connected: bool | None
    vehicle_soc: int | None
    mode: ChargeMode | None
    manual_current_a: int | None
    max_current_a: int | None
    charging_allowed: bool | None
    esp_version: str | None
    stm32_version: int | None
    raw: Mapping[str, Any] = field(repr=False)

    @classmethod
    def from_api(cls, data: Mapping[str, Any]) -> StationStatus:
        """Build the status from the answer of /updateData."""
        online = _number(data, "STM32_ONLINE") == 1
        state = _number(data, "EVSE_EVSE_STATE_EXT") if online else None
        vehicle = _number(data, "EVSE_STATE_VEHICLE") if online else None
        control = _nonnegative(data, "EVSE_MISC_CONTROL") if online else None
        if control is not None and control > CTRL_MASK:
            control = None
        limit = _number(data, "BAL_EVSE_MAX_A")
        if limit is not None and not MIN_CURRENT_A <= limit <= MAX_CURRENT_A:
            limit = None
        mode = _number(data, "CHARGE_MODE")
        measured = online and _number(data, "MID_STATUS") == 1
        plugged = vehicle in VEHICLE_PLUGGED

        power = session = None
        if online:
            if measured:
                power = _number(data, "MID_POWER_TOTAL")
                power = None if power is None else max(0, power)
            elif (rated := _nonnegative(data, "EVSE_POWER")) is not None:
                power = rated * 100
            # An absent flag must not look like a meter reset to HA's recorder.
            active = _number(data, "SESSION_ACTIVE")
            if active == 0:
                session = 0
            elif active == 1:
                session = _nonnegative(data, "SESSION_WH")

        soc = None
        if (
            plugged
            and data.get("CME_ACTUAL_CHARGE_PROTOCOL") == PROTOCOL_ISO15118_20
            and data.get("CME_AC_FALLBACK_STATUS") != 1
        ):
            soc = _number(data, "CME_EV_SOC")
            if soc is not None and not 0 <= soc <= 100:
                soc = None

        reason, version = data.get("WHY"), data.get("ESP_VERSION")
        return cls(
            online=online,
            state=StationState(state) if state is not None and state in StationState else None,
            reason=reason if isinstance(reason, str) else None,
            reason_value=_number(data, "WHY_V"),
            power_w=power,
            power_measured=measured,
            allowed_current_a=_nonnegative(data, "EVSE_AMPS") if online else None,
            session_energy_wh=session,
            total_energy_wh=_nonnegative(data, "MID_ENERGY_IMPORT") if measured else None,
            vehicle_connected=None if vehicle is None else plugged,
            vehicle_soc=soc,
            mode=ChargeMode(mode) if mode is not None and mode in ChargeMode else None,
            manual_current_a=_nonnegative(data, "BAL_MANUAL_A"),
            max_current_a=limit,
            charging_allowed=None if control is None else not control & CTRL_STOP,
            esp_version=str(version) if version else None,
            stm32_version=_number(data, "STM32_SW_VERSION"),
            raw=data,
        )
