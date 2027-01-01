"""Test Vilmio UDP discovery without opening network sockets."""

import asyncio
import socket
import unittest
from ipaddress import IPv4Interface
from unittest.mock import Mock, call, patch

from vilmio_local import discovery

_IFACE = IPv4Interface("192.168.10.70/26")
_METER = b"VILMIO-METER/1 01234"
_EVSE = b"VILMIO-EVSE/1 4 8000 192.168.10.72 aabbccddeeff EVSE garage"


class TestDiscovery(unittest.IsolatedAsyncioTestCase):
    """Check broadcasts, filtering, cleanup and failure isolation."""

    async def asyncSetUp(self) -> None:
        self.endpoint = self.enterContext(
            patch.object(asyncio.get_running_loop(), "create_datagram_endpoint")
        )
        self.enterContext(patch.object(discovery, "_INTERVAL", 0.0))

    async def test_broadcast(self) -> None:
        """One socket per subnet, two requests per device family."""
        transport = Mock()

        async def open_socket(factory, **kwargs):
            protocol = factory()

            def send(message, _destination):
                if message == b"VILMIO-METER/1?":
                    protocol.datagram_received(_METER, ("192.168.10.71", 48801))
                else:
                    protocol.datagram_received(_EVSE, ("192.168.10.72", 48800))

            transport.sendto.side_effect = send
            return transport, protocol

        self.endpoint.side_effect = open_socket
        result = await discovery.discover([_IFACE, IPv4Interface("192.168.10.75/26")])
        self.assertEqual(result, {"192.168.10.71": "iotmeter", "192.168.10.72": "evse"})
        self.endpoint.assert_awaited_once()
        self.assertEqual(
            self.endpoint.await_args.kwargs,
            {
                "family": socket.AF_INET,
                "local_addr": ("192.168.10.70", 0),
                "allow_broadcast": True,
            },
        )
        self.assertEqual(
            transport.sendto.call_args_list,
            [
                call(b"VILMIO-EVSE/1?", ("192.168.10.127", 48800)),
                call(b"VILMIO-METER/1?", ("192.168.10.127", 48801)),
            ]
            * 2,
        )
        transport.close.assert_called_once()

    async def test_skip_non_lan(self) -> None:
        """Only usable addresses on RFC 1918 subnets may trigger queries."""
        addresses = [
            "0.0.0.0/0",
            "127.0.0.1/8",
            "169.254.1.1/16",
            "100.64.1.1/24",
            "203.0.113.1/24",
            "192.168.1.1/8",
            "192.168.1.255/24",
            "10.0.1.0/24",
            "10.0.1.5/31",
            "10.0.1.5/32",
        ]
        self.assertEqual(await discovery.discover([IPv4Interface(x) for x in addresses]), {})
        self.endpoint.assert_not_awaited()

    async def test_unavailable_interface(self) -> None:
        """One rejected broadcast must not lose results from other adapters."""
        transport = Mock()

        async def open_socket(factory, *, local_addr, **kwargs):
            if local_addr[0].startswith("10."):
                raise PermissionError
            protocol = factory()
            protocol.datagram_received(_METER, ("172.18.2.3", 48801))
            return transport, protocol

        self.endpoint.side_effect = open_socket
        result = await discovery.discover([IPv4Interface("10.1.1.1/24"), IPv4Interface("172.18.2.2/24")])
        self.assertEqual(result, {"172.18.2.3": "iotmeter"})
        self.assertEqual(self.endpoint.await_count, 2)
        transport.close.assert_called_once()

    async def test_close_on_error_or_cancellation(self) -> None:
        """Both a blocked send and cancellation release the socket."""
        transport = Mock()
        self.endpoint.return_value = (transport, Mock())
        transport.sendto.side_effect = PermissionError
        self.assertEqual(await discovery.discover([_IFACE]), {})
        transport.close.assert_called_once()
        transport.sendto.side_effect = asyncio.CancelledError
        with self.assertRaises(asyncio.CancelledError):
            await discovery.discover([_IFACE])
        self.assertEqual(transport.close.call_count, 2)


class TestReplies(unittest.TestCase):
    """Validate datagrams independently of the transport."""

    def setUp(self) -> None:
        self.found = {}
        self.replies = discovery._Replies(_IFACE.network, {str(_IFACE.ip)}, self.found)

    def test_bad_sources(self) -> None:
        """Reject remote, self, broadcast, network and malformed sources."""
        for host in (
            "192.168.10.1",
            "192.168.10.70",
            "192.168.10.127",
            "192.168.10.64",
            "127.0.0.1",
            "invalid",
        ):
            self.replies.datagram_received(_METER, (host, 48801))
        self.replies.datagram_received(_EVSE, ("192.168.10.73", 48800))
        self.replies.datagram_received(_EVSE, ("192.168.10.72", 48801))
        self.replies.datagram_received(_METER, ("192.168.10.73", 48800))
        self.assertEqual(self.found, {})

    def test_bad_payloads(self) -> None:
        """Reject invalid length, encoding, version, type, port and identity."""
        for data in (
            b"",
            b"VILMIO-METER/1 111",
            _METER + b"\x00",
            _METER + b" ",
            _METER + b"\xff",
            _METER + b"x" * 18,
        ):
            self.replies.datagram_received(data, ("192.168.10.71", 48801))
        for data in (
            b"VILMIO-EVSE/1 4 8000 ",
            _EVSE + b"\n",
            _EVSE + b"\xff",
            _EVSE + b"x" * 22,
            _EVSE.replace(b" 4 ", b" 3 "),
            _EVSE.replace(b"8000", b"8888"),
            _EVSE.replace(b"aa", b"xx"),
            _EVSE.replace(b"/1", b"/2"),
            _EVSE + b"x" * 128,
        ):
            self.replies.datagram_received(data, ("192.168.10.72", 48800))
        self.assertEqual(self.found, {})

    def test_limits(self) -> None:
        """Bound accepted candidates and work per interface."""
        with patch.object(discovery, "_MAX_RESULTS", 2):
            for number in range(71, 74):
                self.replies.datagram_received(_METER, (f"192.168.10.{number}", 48801))
        self.assertEqual(len(self.found), 2)
        for _ in range(discovery._MAX_PACKETS):
            self.replies.datagram_received(b"", ("192.168.10.80", 48801))
        self.replies.datagram_received(_METER, ("192.168.10.80", 48801))
        self.assertEqual(len(self.found), 2)
