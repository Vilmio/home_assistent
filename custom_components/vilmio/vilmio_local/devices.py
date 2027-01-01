"""Identify a device without credentials and read its meter registers."""

import json
import re
from dataclasses import dataclass
from ipaddress import IPv4Address

import aiohttp

from . import iotmeter, pvrouter
from .discovery import _PRIVATE_NETWORKS

MODELS = {"evse": "EVSE HLC", "iotmeter": "IoTMeter", "pvrouter": "PVRouter"}
PREFIXES = {"evse": "evse", "wattmeter": "iotmeter", "iotmeter": "iotmeter", "pv-router": "pvrouter"}
PARSERS = {"iotmeter": iotmeter.parse, "pvrouter": pvrouter.parse}
MAX_BYTES = 65536


class DeviceError(Exception):
    """No usable response from a local device."""


@dataclass(frozen=True)
class Device:
    """Identity scoped to a product family."""

    kind: str
    serial: str

    @property
    def uid(self) -> str:
        return f"{self.kind}:{self.serial}"

    @property
    def title(self) -> str:
        return f"{MODELS[self.kind]} {self.serial}"


def local_address(host: str) -> str:
    """Only allow private IPv4 addresses and local simulators."""
    ip = IPv4Address(host)
    if not ip.is_loopback and not any(ip in subnet for subnet in _PRIVATE_NETWORKS):
        raise ValueError("Expected a local IPv4 address")
    return str(ip)


def parse_identity(data: dict) -> Device:
    """Never use the address advertised in the response."""
    label = data.get("ID")
    if not isinstance(label, str):
        raise DeviceError("Missing identity")
    prefix, _, serial = label.partition(":")
    kind = PREFIXES.get(prefix.strip().casefold())
    serial = serial.strip()
    if not kind or not serial.isprintable() or not 4 <= len(serial) <= 22:
        raise DeviceError("Unsupported identity")
    if kind == "evse" and (data.get("TYPE") != 4 or not re.fullmatch(r"[0-9]{5}", serial)):
        raise DeviceError("Unexpected station identity")
    if kind == "pvrouter" and not re.fullmatch(r"[0-9]{4,5}", serial):
        raise DeviceError("Unexpected PVRouter identity")
    return Device(kind, serial)


async def _get(session: aiohttp.ClientSession, host: str, path: str) -> dict:
    try:
        async with session.get(
            f"http://{local_address(host)}:8000/{path}",
            timeout=aiohttp.ClientTimeout(total=4),
            allow_redirects=False,
        ) as response:
            if response.status != 200:
                raise DeviceError("Unexpected HTTP status")
            payload = bytearray()
            async for chunk in response.content.iter_chunked(4096):
                payload.extend(chunk)
                if len(payload) > MAX_BYTES:
                    raise DeviceError("Unexpected response size")
        data = json.loads(payload)
    except (aiohttp.ClientError, TimeoutError, ValueError, RecursionError) as err:
        raise DeviceError("No valid response") from err
    if not isinstance(data, dict):
        raise DeviceError("Expected a JSON object")
    return data


async def identify(session: aiohttp.ClientSession, host: str) -> Device:
    """Public identity endpoint shared by all three products."""
    return parse_identity(await _get(session, host, "getEspID"))


async def read_meter(
    session: aiohttp.ClientSession, host: str, device: Device
) -> dict[str, int | float | bool | None]:
    """Fetch all readings in one request. Reject swapped devices."""
    data = await _get(session, host, "updateData")
    try:
        return PARSERS[device.kind](data, device.serial)
    except ValueError as err:
        raise DeviceError("Invalid meter data") from err


async def paired_stations(session: aiohttp.ClientSession, host: str) -> set[str]:
    """Get paired Wi-Fi targets. Never connect to addresses returned by the meter."""
    data = await _get(session, host, "evseConfig")
    count, rows = data.get("count"), data.get("stations")
    if (
        isinstance(count, bool)
        or not isinstance(count, int)
        or not isinstance(rows, list)
        or not 0 <= count <= min(len(rows), 10)
    ):
        raise DeviceError("Malformed station list")
    return {
        row["ip"]
        for row in rows[:count]
        if isinstance(row, dict)
        and row.get("mode") == "wifi"
        and row.get("paired") is True
        and isinstance(row.get("ip"), str)
        and row["ip"]
    }
