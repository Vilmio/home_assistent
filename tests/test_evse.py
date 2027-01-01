import unittest

import aiohttp
from aiohttp import web
from aiohttp.test_utils import TestServer
from vilmio_local.evse_hlc import (
    ChargeMode,
    EvseAuthenticationError,
    EvseClient,
    EvseCommandError,
    EvseConnectionError,
    StationState,
    StationStatus,
)

ONLINE = {
    "STM32_ONLINE": 1,
    "EVSE_EVSE_STATE_EXT": 4,
    "EVSE_STATE_VEHICLE": 3,
    "EVSE_AMPS": 16,
    "EVSE_POWER": 110,
    "EVSE_MISC_CONTROL": 0x3E,
    "CHARGE_MODE": 1,
    "BAL_MANUAL_A": 13,
    "BAL_EVSE_MAX_A": 16,
    "SESSION_ACTIVE": 1,
    "SESSION_WH": 1240,
    "WHY": "lim_station",
    "WHY_V": 16,
    "ESP_VERSION": "0.1.13",
}


class StatusTest(unittest.TestCase):
    def test_energy_gaps_are_not_resets(self):
        middle = {**ONLINE, "SESSION_WH": 10050}
        del middle["SESSION_ACTIVE"]
        rows = [{**ONLINE, "SESSION_WH": 10000}, middle, {**ONLINE, "SESSION_WH": 10100}]
        self.assertEqual([StationStatus.from_api(r).session_energy_wh for r in rows], [10000, None, 10100])
        for flag in (None, False, True, 2, -1, "0"):
            self.assertIsNone(StationStatus.from_api({**ONLINE, "SESSION_ACTIVE": flag}).session_energy_wh)
        self.assertEqual(StationStatus.from_api({**ONLINE, "SESSION_ACTIVE": 0}).session_energy_wh, 0)
        for bad in (-1, True, None, "20"):
            status = StationStatus.from_api(
                {**ONLINE, "SESSION_WH": bad, "MID_STATUS": 1, "MID_ENERGY_IMPORT": bad}
            )
            self.assertIsNone(status.session_energy_wh)
            self.assertIsNone(status.total_energy_wh)

    def test_without_meter(self):
        s = StationStatus.from_api(ONLINE)
        self.assertEqual(
            (s.state, s.mode, s.power_w, s.power_measured),
            (StationState.CHARGING, ChargeMode.FAST, 11000, False),
        )
        self.assertEqual((s.session_energy_wh, s.total_energy_wh, s.vehicle_soc), (1240, None, None))
        self.assertTrue(s.vehicle_connected and s.charging_allowed)

    def test_meter_and_soc(self):
        s = StationStatus.from_api(
            {
                **ONLINE,
                "MID_STATUS": 1,
                "MID_POWER_TOTAL": -3,
                "MID_ENERGY_IMPORT": 4123456,
                "CME_ACTUAL_CHARGE_PROTOCOL": 4,
                "CME_EV_SOC": 63,
            }
        )
        self.assertEqual((s.power_w, s.total_energy_wh, s.vehicle_soc), (0, 4123456, 63))
        fallback = {**ONLINE, "CME_ACTUAL_CHARGE_PROTOCOL": 4, "CME_EV_SOC": 63, "CME_AC_FALLBACK_STATUS": 1}
        self.assertIsNone(StationStatus.from_api(fallback).vehicle_soc)

    def test_offline_and_unknown_values(self):
        s = StationStatus.from_api({"STM32_ONLINE": 0, "WHY": "offline", "CHARGE_MODE": 1})
        self.assertEqual(
            (s.online, s.state, s.power_w, s.session_energy_wh, s.charging_allowed, s.vehicle_connected),
            (False, None, None, None, None, None),
        )
        s = StationStatus.from_api({"STM32_ONLINE": 1, "EVSE_EVSE_STATE_EXT": 99, "CHARGE_MODE": 42})
        self.assertEqual((s.state, s.mode, s.reason), (None, None, None))


class ClientTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.requests, self.answers = (
            [],
            {"/updateData": (200, ONLINE), "/getEspID": (200, {"ID": "EVSE: 12345", "TYPE": 4})},
        )

        async def handle(request):
            body = await request.json() if request.method == "POST" else None
            self.requests.append((request.path, body, request.headers.get("Authorization")))
            status, answer = self.answers.get(request.path, (200, {"process": 1}))
            if status == 302:
                raise web.HTTPFound(answer)
            return (
                web.Response(text=answer, status=status)
                if isinstance(answer, str)
                else web.json_response(answer, status=status)
            )

        app = web.Application()
        app.router.add_route("*", "/{path:.*}", handle)
        self.server = TestServer(app)
        await self.server.start_server()
        self.session = aiohttp.ClientSession()
        self.client = EvseClient(self.server.host, self.session, "secret", self.server.port, timeout_s=2)

    async def asyncTearDown(self):
        await self.session.close()
        await self.server.close()

    async def test_reads(self):
        self.assertEqual((await self.client.get_info()).station_id, "12345")
        self.assertEqual((await self.client.get_status()).allowed_current_a, 16)
        self.assertEqual([r[2] for r in self.requests], [None, "Bearer secret"])

    async def test_stop_changes_one_bit_and_drops_one_shot_commands(self):
        await self.client.set_charging_allowed(False)
        self.assertEqual(
            self.requests[-1][:2], ("/updateEvse", {"variable": "EVSE_MISC_CONTROL", "value": 0x39})
        )
        await self.client.set_charging_allowed(True)
        self.assertEqual(self.requests[-1][1]["value"], 0x38)

    async def test_stop_offline_sends_nothing(self):
        self.answers["/updateData"] = (200, {"STM32_ONLINE": 0})
        with self.assertRaises(EvseCommandError):
            await self.client.set_charging_allowed(False)
        self.assertEqual(len(self.requests), 1)

    async def test_switch_ignores_stale_and_invalid_registers(self):
        for field in (
            {"STM32_ONLINE": 0},
            {"STM32_ONLINE": True},
            *({"EVSE_MISC_CONTROL": raw} for raw in (None, True, False, -1, 128, 65535, "62", 1.0)),
        ):
            payload = {**ONLINE, **field}
            self.answers["/updateData"] = (200, payload)
            self.assertIsNone(StationStatus.from_api(payload).charging_allowed)
            for enabled in (True, False):
                with self.assertRaises(EvseCommandError):
                    await self.client.set_charging_allowed(enabled)
        self.assertTrue(all(path == "/updateData" for path, *_ in self.requests))

    async def test_current_rechecks_station_limit_before_writing(self):
        for invalid in (10.9, True, 5):
            with self.assertRaises(ValueError):
                await self.client.set_manual_current(invalid)
        self.assertEqual(self.requests, [])
        missing = dict(ONLINE)
        del missing["BAL_EVSE_MAX_A"]
        for reading in (
            missing,
            {**ONLINE, "STM32_ONLINE": 0},
            *({**ONLINE, "BAL_EVSE_MAX_A": v} for v in (0, -1, True, "32", 81, 5, 15)),
        ):
            self.answers["/updateData"] = (200, reading)
            with self.assertRaises(EvseCommandError):
                await self.client.set_manual_current(16)
        self.answers["/updateData"] = (200, ONLINE)
        with self.assertRaises(EvseCommandError):
            await self.client.set_manual_current(17)
        await self.client.set_manual_current(16)
        self.assertEqual(
            [(path, body) for path, body, _ in self.requests if body is not None],
            [("/updateSetting", {"variable": "BAL_MANUAL_A", "value": 16})],
        )

    async def test_errors(self):
        self.answers["/updateSetting"] = (409, {"process": 0, "error": "RS485 active"})
        with self.assertRaisesRegex(EvseCommandError, "RS485 active"):
            await self.client.set_mode(ChargeMode.ECO)
        self.answers["/updateSetting"] = (200, {"process": 0})
        with self.assertRaises(EvseCommandError):
            await self.client.set_manual_current(10)
        with self.assertRaises(ValueError):
            await self.client.set_manual_current(5)
        for answer in (
            (500, {"process": "error"}),
            (200, "<html>"),
            (200, "[1]"),
            (200, {"other": 1}),
            (302, "/getEspID"),
        ):
            self.answers["/updateData"] = answer
            with self.assertRaises(EvseConnectionError):
                await self.client.get_status()
        self.answers["/updateData"] = (401, {"error": "login required"})
        with self.assertRaises(EvseAuthenticationError):
            await self.client.get_status()
        self.answers["/getEspID"] = (200, {"ID": "Wattmeter: 1", "TYPE": 1})
        with self.assertRaises(EvseConnectionError):
            await self.client.get_info()
        await self.server.close()
        with self.assertRaises(EvseConnectionError):
            await self.client.get_status()

    async def test_changed_station_never_receives_key_or_command(self):
        client = EvseClient(self.server.host, self.session, "test", self.server.port, expected_id="54321")
        with self.assertRaises(EvseConnectionError):
            await client.set_mode(ChargeMode.ECO)
        self.assertEqual(self.requests, [("/getEspID", None, None)])

    async def test_checked_station(self):
        client = EvseClient(self.server.host, self.session, "test", self.server.port, expected_id="12345")
        await client.get_status()
        self.assertEqual(self.requests, [("/getEspID", None, None), ("/updateData", None, "Bearer test")])
