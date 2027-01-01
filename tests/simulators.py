"""Loopback-only EVSE, IoTMeter and PV-router for integration tests on Linux."""

import asyncio
from collections import Counter
from collections.abc import AsyncIterator
from contextlib import AsyncExitStack, asynccontextmanager
from copy import deepcopy

from aiohttp import web
from test_evse import ONLINE
from test_iotmeter import EXAMPLE as METER
from test_pvrouter import EXAMPLE as ROUTER

_IDLE = {
    "EVSE_EVSE_STATE_EXT": 0,
    "EVSE_STATE_VEHICLE": 1,
    "EVSE_AMPS": 0,
    "EVSE_POWER": 0,
    "SESSION_ACTIVE": 0,
    "WHY": "idle",
    "WHY_V": 0,
}


class Lab:
    """Mutable response data for one isolated test run."""

    def __init__(self) -> None:
        self.reads: Counter[str] = Counter()
        self.key: str | None = None
        self.evse = deepcopy(ONLINE)
        self.evse.update(
            SESSION_CHARGE_S=4980,
            SESSION_MID=1,
            EVSE_STATE_EVSE=7,
            CME_ACTUAL_CHARGE_PROTOCOL=4,
            CME_EV_SOC=68,
            MID_STATUS=1,
            MID_POWER_TOTAL=10950,
            MID_ENERGY_IMPORT=2385600,
            SESSION_WH=14800,
        )
        self.iotmeter = deepcopy(METER)
        self.second = dict(METER, ID="67890", P1=960, P2=0, P3=0)
        self.pvrouter = deepcopy(ROUTER)

    def write(self, path: str, body: object) -> bool:
        """Accept only the three commands supported by the integration."""
        if self.evse.get("STM32_ONLINE") != 1:
            return False
        if not isinstance(body, dict) or set(body) != {"variable", "value"}:
            return False
        name, value = body["variable"], body["value"]
        if not isinstance(value, int) or isinstance(value, bool):
            return False
        if path == "/updateSetting":
            if not (
                (name == "CHARGE_MODE" and 0 <= value <= 3)
                or (name == "BAL_MANUAL_A" and 6 <= value <= self.evse.get("BAL_EVSE_MAX_A", 0))
            ):
                return False
        elif path == "/updateEvse" and name == "EVSE_MISC_CONTROL":
            # Povolena je jen zmena bitu STOP bez opakovani jednorazovych prikazu.
            control = self.evse.get("EVSE_MISC_CONTROL")
            if not isinstance(control, int):
                return False
            keep = control & 0x78
            if value not in (keep, keep | 1):
                return False
            self.evse.update(_IDLE if value & 1 else {k: ONLINE[k] for k in _IDLE})
        else:
            return False
        self.evse[name] = value
        return True


def _app(lab: Lab, kind: str, identity: dict) -> web.Application:
    """Keep identity public, including when EVSE authentication is enabled."""

    async def handle(request: web.Request) -> web.Response:
        if kind == "second" and request.path == "/evseConfig":
            return web.json_response({"count": 0, "stations": []})
        if kind == "iotmeter" and request.path == "/evseConfig":
            return web.json_response(
                {"count": 1, "stations": [{"mode": "wifi", "ip": "127.0.0.1", "paired": True}]}
            )
        if request.path == "/getEspID":
            return web.json_response(identity)
        if kind == "evse" and lab.key is not None:
            if request.headers.get("Authorization") != f"Bearer {lab.key}":
                return web.json_response({"error": "login required"}, status=401)
        if request.path == "/updateData":
            lab.reads[kind] += 1
            return web.json_response(getattr(lab, kind))
        try:
            body = await request.json()
        except ValueError:
            body = None
        if not lab.write(request.path, body):
            return web.json_response({"process": 0}, status=400)
        return web.json_response({"process": 1})

    app = web.Application(client_max_size=1024)
    app.router.add_get("/getEspID", handle)
    app.router.add_get("/updateData", handle)
    if kind in {"iotmeter", "second"}:
        app.router.add_get("/evseConfig", handle)
    if kind == "evse":
        app.router.add_post("/updateSetting", handle)
        app.router.add_post("/updateEvse", handle)
    return app


@asynccontextmanager
async def devices() -> AsyncIterator[Lab]:
    """Serve the four fixtures on separate loopback addresses on port 8000."""
    lab = Lab()
    async with AsyncExitStack() as stack:
        for host, kind, info in (
            ("127.0.0.1", "evse", {"ID": "EVSE: 12345", "TYPE": 4}),
            ("127.0.0.2", "iotmeter", {"ID": " Wattmeter: 12345"}),
            ("127.0.0.3", "pvrouter", {"ID": " PV-router: 01234"}),
            ("127.0.0.4", "second", {"ID": " IoTMeter: 67890"}),
        ):
            runner = web.AppRunner(_app(lab, kind, {**info, "IP": host}), access_log=None)
            await runner.setup()
            stack.push_async_callback(runner.cleanup)
            await web.TCPSite(runner, host, 8000).start()
        yield lab


async def _main() -> None:
    async with devices():
        await asyncio.Event().wait()


if __name__ == "__main__":
    try:
        asyncio.run(_main())
    except KeyboardInterrupt:
        pass
