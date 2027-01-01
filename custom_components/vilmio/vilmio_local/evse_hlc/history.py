"""Public, anonymous fields of completed charging sessions."""

from dataclasses import dataclass

from .exceptions import EvseConnectionError
from .models import _number

SESSION_LIMIT = 20


@dataclass(frozen=True, slots=True)
class ChargingSession:
    """Unix start, elapsed time in seconds and energy in Wh."""

    start: int | None
    duration: int
    wh: int
    measured: bool


@dataclass(frozen=True, slots=True)
class SessionHistory:
    """Completed sessions, most recent first. No driver or vehicle identifiers."""

    sessions: tuple[ChargingSession, ...]
    older: bool

    @classmethod
    def from_api(cls, data: dict) -> "SessionHistory":
        """Only keep bounded numeric values, before caching or sending to HA."""
        records = data.get("history")
        if not isinstance(records, list):
            raise EvseConnectionError("unexpected history response")
        rows = []
        # Stanice vraci nejstarsi zaznam prvni, cas bez synchronizace muze byt nulovy.
        for raw in reversed(records[-SESSION_LIMIT:]):
            if not isinstance(raw, dict):
                continue
            start, duration, wh, mid = (_number(raw, key) for key in ("s", "d", "wh", "mid"))
            if duration is None or not 0 <= duration <= 0xFFFFFFFF:
                continue
            if wh is None or not 0 <= wh <= 0xFFFFFFFF:
                continue
            if start is None or not 0 < start <= 253402300799:
                start = None
            rows.append(ChargingSession(start, duration, wh, mid == 1))
        older = _number(data, "older") or 0
        return cls(tuple(rows), len(records) > SESSION_LIMIT or older > 0)
