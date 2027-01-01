"""Decode read-only IoTMeter /updateData responses."""

_PHASES = (1, 2, 3)

SENSORS = {
    "power": ("W", "Grid power", "Výkon sítě"),
    "energy_import": ("kWh", "Energy imported", "Odebraná energie"),
    "energy_export": ("kWh", "Energy exported", "Dodaná energie"),
    "energy_import_today": ("kWh", "Energy imported today", "Odebraná energie dnes"),
    "energy_export_today": ("kWh", "Energy exported today", "Dodaná energie dnes"),
    "energy_import_yesterday": (
        "kWh",
        "Energy imported yesterday",
        "Odebraná energie včera",
    ),
    "energy_export_yesterday": (
        "kWh",
        "Energy exported yesterday",
        "Dodaná energie včera",
    ),
    **{
        f"{key}_l{phase}": (unit, f"{en} L{phase}", f"{cs} L{phase}")
        for key, unit, en, cs in (
            ("power", "W", "Grid power", "Výkon sítě"),
            ("current", "A", "Current", "Proud"),
            ("voltage", "V", "Voltage", "Napětí"),
            ("power_factor", "%", "Power factor", "Účiník"),
        )
        for phase in _PHASES
    },
}
BINARY_SENSORS = {
    "ac_in": ("AC input", "Vstup HDO"),
    "relay": ("Relay", "Relé"),
}


def _register(raw: object, limit: int = 0xFFFF, *, signed: bool = False) -> int | None:
    """Decode unsigned registers and signed words in both firmware formats."""
    if not isinstance(raw, int) or isinstance(raw, bool):
        return None
    if not (-32768 if signed else 0) <= raw <= limit:
        return None
    return raw - 65536 if signed and raw > 32767 else raw


def _energy(data: dict, suffix: str) -> float | None:
    """Sum only complete sets of three counters, reported in hundredths of kWh."""
    limit = 0xFFFFFFFF if suffix.startswith("t") else 0xFFFF
    total = 0
    for phase in _PHASES:
        raw = _register(data.get(f"E{phase}{suffix}"), limit)
        if raw is None:
            return None
        total += raw
    return total / 100


def parse(data: dict, device_id: str) -> dict[str, int | float | bool | None]:
    """Validate device identity and all three power readings on every refresh."""
    if not isinstance(data, dict):
        raise ValueError("Expected an IoTMeter object")
    uid = data.get("ID")
    if type(uid) not in (str, int) or not device_id or str(uid) != device_id:
        raise ValueError("IoTMeter ID mismatch")

    # Pred prvnim merenim jsou registry nulove.
    # Falesna nula by vedla v HA k novemu zapocteni energie.
    if data.get("WATTMETER_TIME") == 0:
        raise ValueError("IoTMeter is starting up")

    result: dict[str, int | float | bool | None] = {}
    total = 0
    for phase in _PHASES:
        power = _register(data.get(f"P{phase}"), signed=True)
        if power is None:
            raise ValueError(f"Invalid IoTMeter power on L{phase}")
        total += power
        result[f"power_l{phase}"] = power
        current = _register(data.get(f"I{phase}"), signed=True)
        result[f"current_l{phase}"] = current / 100 if current is not None else None
        result[f"voltage_l{phase}"] = _register(data.get(f"U{phase}"))
        # Ucinik 0,98 uz je v procentech jako 98.
        result[f"power_factor_l{phase}"] = _register(data.get(f"F{phase}"), 100)
    result["power"] = total

    for direction, code in (("import", "P"), ("export", "N")):
        result[f"energy_{direction}"] = _energy(data, f"t{code}")
        result[f"energy_{direction}_today"] = _energy(data, f"d{code}")
        yesterday = _register(data.get(f"EpD{code}"), 3 * 0xFFFF)
        result[f"energy_{direction}_yesterday"] = yesterday / 100 if yesterday is not None else None

    for key, register in (("ac_in", "A"), ("relay", "RELAY")):
        bit = _register(data.get(register), 1)
        result[key] = bool(bit) if bit is not None else None
    return result
