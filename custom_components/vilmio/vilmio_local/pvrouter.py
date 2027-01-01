"""Decode read-only PV-router telemetry from GET /updateData on the ESP32."""

import re
from typing import TypeGuard

SENSORS = {
    "power": ("W", "Grid power", "Výkon sítě"),
    "voltage_l1": ("V", "Voltage L1", "Napětí L1"),
    "current_l1": ("A", "Current L1", "Proud L1"),
    "energy_import": ("kWh", "Energy imported", "Odebraná energie"),
    "energy_export": ("kWh", "Energy exported", "Dodaná energie"),
    "energy_import_today": ("kWh", "Energy imported today", "Odebraná energie dnes"),
    "energy_export_today": ("kWh", "Energy exported today", "Dodaná energie dnes"),
    "regulation_power": ("W", "Regulation power", "Výkon pro regulaci"),
    "boiler_power": ("W", "Water heater power", "Příkon bojleru"),
    "boiler_current": ("A", "Water heater current", "Proud bojleru"),
    "boiler_energy": ("kWh", "Water heater energy", "Spotřeba bojleru"),
    "boiler_energy_today": (
        "kWh",
        "Water heater energy today",
        "Spotřeba bojleru dnes",
    ),
    "inverter_soc": ("%", "Inverter battery level", "Nabití baterie střídače"),
}

BINARY_SENSORS = {
    "ac_in": ("AC input", "Vstup HDO"),
    "relay": ("Relay", "Relé"),
}


def _integer(value: object) -> TypeGuard[int]:
    """Avoid interpreting JSON booleans as meter readings."""
    return isinstance(value, int) and not isinstance(value, bool)


def _register(data: dict, key: str, minimum: int = 0, maximum: int = 65535) -> int:
    """Validate a meter register without treating missing data as zero."""
    value = data.get(key)
    if not _integer(value) or not minimum <= value <= maximum:
        raise ValueError(f"Invalid PV-router register {key}")
    return value


def _signed(value: int) -> int:
    """The regulation register is unsigned on the wire, unlike averaged P1."""
    return value - 65536 if value > 32767 else value


def parse(data: dict, device_id: str) -> dict[str, int | float | bool | None]:
    """Check the device ID and convert watts, centiamps and 10 Wh counters."""
    if (
        not isinstance(data, dict)
        or not isinstance(device_id, str)
        or not re.fullmatch(r"[0-9]{4,5}", device_id)
        or str(data.get("ID")) != device_id
    ):
        raise ValueError("Invalid or mismatched PV-router ID")

    # Pri startu jsou citace nulove. Nehlasit falesny reset elektromeru.
    if data.get("WATTMETER_TIME") == 0:
        raise ValueError("PV-router is starting up")

    # Stridac pri obnove pripojeni drzi posledni hodnoty.
    soc = data.get("soc")
    status = data.get("status")
    if not _integer(status) or status != 1 or not _integer(soc) or not 0 <= soc <= 100:
        soc = None

    # Zaporny prikon bojleru ma v prehledu firmwaru hodnotu nula.
    boiler = _signed(_register(data, "P_TUV", -32768))
    return {
        "power": _signed(_register(data, "P1", -32768)),
        "voltage_l1": _register(data, "U1"),
        "current_l1": _register(data, "I1") / 100,
        "energy_import": _register(data, "E1_P", maximum=0xFFFFFFFF) / 100,
        "energy_export": _register(data, "E1_N", maximum=0xFFFFFFFF) / 100,
        "energy_import_today": _register(data, "E1_P_day") / 100,
        "energy_export_today": _register(data, "E1_N_day") / 100,
        "regulation_power": _signed(_register(data, "P_REGULATION", -32768)),
        "boiler_power": max(0, boiler),
        "boiler_current": _register(data, "I_TUV") / 100,
        "boiler_energy": _register(data, "E_TUV", maximum=0xFFFFFFFF) / 100,
        "boiler_energy_today": _register(data, "E_TUV_day") / 100,
        "inverter_soc": soc,
        "ac_in": bool(_register(data, "HDO", maximum=1)),
        # RELAY se objevi az po prepnuti vystupu.
        "relay": bool(_register(data, "RELAY", maximum=1)) if "RELAY" in data else None,
    }
