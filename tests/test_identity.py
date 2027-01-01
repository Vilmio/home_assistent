"""Identity, payload and local network boundaries."""

import json
import unittest
from unittest.mock import MagicMock

from vilmio_local.devices import DeviceError, identify, local_address, paired_stations, parse_identity


class IdentityTests(unittest.IsolatedAsyncioTestCase):
    def test_models(self):
        for label, kind in (
            (" Wattmeter: 01234", "iotmeter"),
            ("IoTMeter: 01234", "iotmeter"),
            (" PV-router: 01234", "pvrouter"),
            ("EVSE: 01234", "evse"),
        ):
            data = {"ID": label, "IP": "192.168.4.1"}
            if kind == "evse":
                data["TYPE"] = 4
            self.assertEqual(parse_identity(data).uid, kind + ":01234")

    def test_unrelated_or_incomplete(self):
        for data in (
            {},
            {"ID": 5},
            {"ID": "EVSE: 12345"},
            {"ID": "EVSE: 12345", "TYPE": 3},
            {"ID": "PV-router: not-id"},
            {"ID": "unknown: 12345"},
            {"ID": "Wattmeter: 12\n34"},
        ):
            with self.assertRaises(DeviceError):
                parse_identity(data)

    def test_addresses(self):
        for ip in ("127.0.0.1", "10.0.0.3", "172.16.0.1", "192.168.1.1"):
            self.assertEqual(local_address(ip), ip)
        for ip in ("224.0.0.1", "example.org", "192.168.1.1@8.8.8.8", "169.254.169.254", "8.8.8.8"):
            with self.assertRaises(ValueError):
                local_address(ip)

    async def test_reject_redirects_and_malformed_json(self):
        for status, body in ((301, b""), (200, b"[]"), (200, b"{"), (200, b"x" * 65537)):
            session = MagicMock()
            response = MagicMock()
            session.get.return_value.__aenter__.return_value = response
            response.status = status
            response.content.iter_chunked.return_value.__aiter__.return_value = [body]
            with self.assertRaises(DeviceError):
                await identify(session, "10.0.0.3")
            self.assertFalse(session.get.call_args.kwargs["allow_redirects"])

    async def test_paired_stations(self):
        session = MagicMock()
        response = MagicMock()
        session.get.return_value.__aenter__.return_value = response
        response.status = 200
        link = {"mode": "wifi", "paired": True, "ip": "192.168.10.2"}
        rows = [
            link,
            {**link, "mode": "rs485", "ip": "192.168.10.3"},
            {**link, "paired": False, "ip": "192.168.10.4"},
            {**link, "ip": "192.168.10.5"},
        ]
        for count in (0, 3, -1, True, 12):
            response.content.iter_chunked.return_value.__aiter__.return_value = [
                json.dumps({"stations": rows, "count": count}).encode()
            ]
            if not isinstance(count, bool) and count in (0, 3):
                self.assertEqual(
                    await paired_stations(session, "192.168.10.1"), {link["ip"]} if count else set()
                )
            else:
                with self.assertRaises(DeviceError):
                    await paired_stations(session, "192.168.10.1")
        self.assertEqual(session.get.call_count, 5)
