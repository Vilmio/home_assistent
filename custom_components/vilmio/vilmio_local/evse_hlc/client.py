"""Client of the local HTTP API."""

from __future__ import annotations

import asyncio
import json
from time import monotonic
from typing import Any

import aiohttp
from yarl import URL

from ..devices import MAX_BYTES, DeviceError, parse_identity
from .exceptions import EvseAuthenticationError, EvseCommandError, EvseConnectionError
from .history import SESSION_LIMIT, SessionHistory
from .models import CTRL_KEEP, CTRL_STOP, MIN_CURRENT_A, ChargeMode, StationInfo, StationStatus, _number

DEFAULT_PORT = 8000


class EvseClient:
    """One charging station. The caller owns the session."""

    def __init__(
        self,
        host: str,
        session: aiohttp.ClientSession,
        key: str | None = None,
        port: int = DEFAULT_PORT,
        timeout_s: float = 10,
        *,
        expected_id: str | None = None,
    ) -> None:
        self._url = URL.build(scheme="http", host=host, port=port)
        self._session = session
        self._expected_id = expected_id
        self._headers = {"Authorization": f"Bearer {key}"} if key else {}
        self._timeout = aiohttp.ClientTimeout(total=timeout_s)
        # Jeden pozadavek najednou, bez dalsiho povelu mezi ctenim a zapisem.
        self._lock = asyncio.Lock()
        self._history: SessionHistory | None = None
        self._history_until = 0.0
        self._history_revision: int | None = None

    async def _request(
        self,
        method: str,
        path: str,
        body: dict[str, Any] | None = None,
        *,
        query: dict[str, int] | None = None,
    ) -> dict[str, Any]:
        public = path == "/getEspID"
        if not public and self._expected_id is not None:
            if (await self._info()).station_id != self._expected_id:
                raise EvseConnectionError("station identity changed")
        try:
            # Pri presmerovani by mohl klic odejit na jiny server.
            async with self._session.request(
                method,
                self._url.with_path(path).with_query(query),
                json=body,
                headers={} if public else self._headers,
                timeout=self._timeout,
                allow_redirects=False,
            ) as response:
                status = response.status
                text = bytearray()
                async for chunk in response.content.iter_chunked(4096):
                    text.extend(chunk)
                    if len(text) > MAX_BYTES:
                        raise EvseConnectionError("unexpected response size")
        except (aiohttp.ClientError, TimeoutError, UnicodeError, LookupError) as exc:
            raise EvseConnectionError(type(exc).__name__) from exc
        if status == 401:
            raise EvseAuthenticationError("the station needs a valid key")
        try:
            data = json.loads(text)
        except (ValueError, RecursionError) as exc:
            raise EvseConnectionError(f"HTTP {status}, not JSON") from exc
        if not isinstance(data, dict):
            raise EvseConnectionError("unexpected answer")
        if body is not None and (status != 200 or data.get("process") != 1):
            raise EvseCommandError(str(data.get("error") or f"refused, HTTP {status}"))
        if status != 200:
            raise EvseConnectionError(f"HTTP {status}")
        return data

    async def get_info(self) -> StationInfo:
        """Identity of the station. Works without the key, so it does not verify it."""
        async with self._lock:
            return await self._info()

    async def _info(self) -> StationInfo:
        try:
            device = parse_identity(await self._request("GET", "/getEspID"))
        except DeviceError as exc:
            raise EvseConnectionError("unexpected identity") from exc
        if device.kind != "evse":
            raise EvseConnectionError("this device is not a charging station")
        return StationInfo(station_id=device.serial)

    async def get_status(self) -> StationStatus:
        """Current data of the station."""
        async with self._lock:
            return await self._status()

    async def _status(self) -> StationStatus:
        data = await self._request("GET", "/updateData")
        if "STM32_ONLINE" not in data:
            raise EvseConnectionError("unexpected answer")
        revision = _number(data, "HISTORY_REV")
        if revision is not None and revision != self._history_revision:
            self._history_revision = revision
            self._history = None
        return StationStatus.from_api(data)

    async def get_sessions(self) -> SessionHistory:
        """Read history on demand. Polling status never downloads session records."""
        async with self._lock:
            if self._history is not None and monotonic() < self._history_until:
                return self._history
            data = await self._request("GET", "/history", query={"last": SESSION_LIMIT, "skip": 0})
            self._history = SessionHistory.from_api(data)
            self._history_until = monotonic() + 60
            return self._history

    async def set_mode(self, mode: ChargeMode) -> None:
        """Change the charging mode. The station keeps it in flash, do not call this periodically."""
        async with self._lock:
            await self._request("POST", "/updateSetting", {"variable": "CHARGE_MODE", "value": int(mode)})

    async def set_manual_current(self, amps: int) -> None:
        """Current for the manual mode. The station keeps it in flash, do not call this periodically."""
        if not isinstance(amps, int) or amps < MIN_CURRENT_A:
            raise ValueError(f"expected a whole number of amperes, at least {MIN_CURRENT_A} A")
        async with self._lock:
            status = await self._status()
            if not status.online or status.max_current_a is None or amps > status.max_current_a:
                raise EvseCommandError("station offline or manual current outside the confirmed limit")
            await self._request("POST", "/updateSetting", {"variable": "BAL_MANUAL_A", "value": amps})

    async def set_charging_allowed(self, allowed: bool) -> None:
        """Stop charging or allow it again."""
        async with self._lock:
            # Registr obsahuje i vyber fazi a autorizaci. Zmenit pouze bit STOP.
            status = await self._status()
            if not status.online:
                raise EvseCommandError("the control unit is offline")
            if status.charging_allowed is None:
                raise EvseCommandError("invalid control register")
            control = status.raw["EVSE_MISC_CONTROL"]
            value = control & CTRL_KEEP | (0 if allowed else CTRL_STOP)
            await self._request("POST", "/updateEvse", {"variable": "EVSE_MISC_CONTROL", "value": value})
