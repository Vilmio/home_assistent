"""Verify session privacy, on-demand requests and HA permissions."""

import asyncio
from dataclasses import asdict
from inspect import unwrap
import json
import unittest
from unittest.mock import Mock, patch

from vilmio_local.evse_hlc import EvseAuthenticationError, EvseClient, EvseConnectionError
from vilmio_local.evse_hlc.history import SessionHistory

RECORD = {"s": 1746400000, "d": 3600, "wh": 6500, "mid": 1, "u": "private", "z": "plate", "t": "tag"}
PUBLIC = {"start": 1746400000, "duration": 3600, "wh": 6500, "measured": True}


class HistoryTest(unittest.IsolatedAsyncioTestCase):
    def test_only_public_fields(self):
        unknown = {**RECORD, "s": 0, "mid": 0, "wh": 0}
        data = {"history": [RECORD, None, {"d": 4}, {**RECORD, "wh": True}, unknown], "older": 1}
        result = SessionHistory.from_api(data)
        self.assertTrue(result.older)
        self.assertEqual(
            [asdict(row) for row in result.sessions],
            [{**PUBLIC, "start": None, "wh": 0, "measured": False}, PUBLIC],
        )
        self.assertFalse(SessionHistory.from_api({"history": []}).older)
        with self.assertRaises(EvseConnectionError):
            SessionHistory.from_api({"history": "unexpected"})

    def test_cap_legacy_response(self):
        history = [{**RECORD, "wh": n} for n in range(50)]
        result = SessionHistory.from_api({"history": history})
        self.assertEqual([row.wh for row in result.sessions], list(range(49, 29, -1)))
        self.assertTrue(result.older)

    async def asyncSetUp(self):
        self.calls = []
        self.answers = {
            "/getEspID": (200, {"ID": "EVSE: 12345", "TYPE": 4}),
            "/updateData": (200, {"STM32_ONLINE": 1, "HISTORY_REV": 1}),
            "/history": (200, {"history": [RECORD], "older": 0}),
        }

        def request(method, url, *, json, headers, timeout, allow_redirects):
            self.assertEqual(method, "GET")
            self.assertIsNone(json)
            self.assertFalse(allow_redirects)
            self.calls.append((url.path_qs, bool(headers.get("Authorization"))))
            return _Reply(*self.answers[url.path])

        self.client = EvseClient("127.0.0.1", Mock(request=request), "example", expected_id="12345")

    async def test_on_demand_and_revision(self):
        await self.client.get_status()
        self.assertEqual(self.calls, [("/getEspID", False), ("/updateData", True)])
        self.calls.clear()
        a, b = await asyncio.gather(self.client.get_sessions(), self.client.get_sessions())
        self.assertEqual(a, b)
        self.assertEqual(self.calls, [("/getEspID", False), ("/history?last=20&skip=0", True)])
        self.answers["/history"] = (200, {"history": []})
        self.answers["/updateData"][1]["HISTORY_REV"] += 1
        await self.client.get_status()
        self.assertFalse((await self.client.get_sessions()).sessions)

    async def test_wrong_station_or_key(self):
        self.answers["/history"] = (401, {})
        with self.assertRaises(EvseAuthenticationError):
            await self.client.get_sessions()
        self.answers["/getEspID"] = (200, {"ID": "EVSE: 54321", "TYPE": 4})
        self.calls.clear()
        with self.assertRaises(EvseConnectionError):
            await self.client.get_sessions()
        self.assertEqual(self.calls, [("/getEspID", False)])


class _Reply:
    """Local HTTP response fixture. No sockets."""

    def __init__(self, status, data):
        self.status = status
        self.payload = json.dumps(data).encode()
        self.content = self

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        pass

    async def iter_chunked(self, size):
        yield self.payload


async def check_sessions(hass, evse, state_id, meter_id):
    """Use the integration loaded by check_ha.py and a local history response."""
    from custom_components.vilmio import sessions
    from homeassistant.components import websocket_api as ws

    stub = Mock(data={})
    stub.config.components = set()
    with patch.object(ws, "async_register_command") as register:
        sessions.async_setup_sessions(stub)
        register.assert_not_called()
        stub.config.components.add(ws.DOMAIN)
        sessions.async_setup_sessions(stub)
        sessions.async_setup_sessions(stub)
        register.assert_called_once_with(stub, sessions._ws_sessions)

    async def request(entity_id, *, allow):
        connection = Mock()
        connection.user.is_admin = False
        connection.user.is_active = True
        connection.user.permissions.check_entity.return_value = allow
        msg = {"id": 5, "type": "vilmio/evse_sessions", "entity_id": entity_id}
        await unwrap(sessions._ws_sessions)(hass, connection, msg)
        return connection

    with patch.object(evse.runtime_data.client, "get_sessions") as read:
        denied = await request(state_id, allow=False)
        assert denied.send_error.call_args.args[1] == ws.ERR_UNAUTHORIZED
        wrong_device = await request(meter_id, allow=True)
        assert wrong_device.send_error.call_args.args[1] == ws.ERR_NOT_FOUND
        read.assert_not_awaited()
        read.return_value = SessionHistory.from_api({"history": [RECORD]})
        allowed = await request(state_id, allow=True)
        allowed.send_result.assert_called_once_with(5, {"sessions": [PUBLIC], "older": False})
        read.side_effect = sessions.EvseError("private response")
        failed = await request(state_id, allow=True)
        failed.send_error.assert_called_once_with(5, ws.ERR_HOME_ASSISTANT_ERROR, "History unavailable")
