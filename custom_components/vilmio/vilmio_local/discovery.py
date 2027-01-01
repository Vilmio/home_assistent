"""Find Vilmio devices via directed IPv4 broadcasts on local networks."""

import asyncio
import re
import socket
from ipaddress import IPv4Address, IPv4Interface, IPv4Network

_PRIVATE_NETWORKS = (
    IPv4Network("10.0.0.0/8"),
    IPv4Network("172.16.0.0/12"),
    IPv4Network("192.168.0.0/16"),
)
_EVSE_PORT = 48800
_METER_PORT = 48801
_QUERIES = (
    (_EVSE_PORT, b"VILMIO-EVSE/1?"),
    (_METER_PORT, b"VILMIO-METER/1?"),
)
_INTERVAL = 0.8
_MAX_RESULTS = 32
_MAX_PACKETS = 128


def _device_type(data: bytes, host: str, port: int) -> str | None:
    """Check the protocol, source port and all advertised fields."""
    if len(data) > 128:
        return None
    try:
        if port == _METER_PORT and data.startswith(b"VILMIO-METER/1 "):
            uid = data.removeprefix(b"VILMIO-METER/1 ").decode()
            if 4 <= len(uid) <= 22 and uid == uid.strip() and uid.isprintable():
                return "iotmeter"
        if port == _EVSE_PORT and data.startswith(b"VILMIO-EVSE/1 4 8000 "):
            addr, serial, name = data.removeprefix(b"VILMIO-EVSE/1 4 8000 ").split(b" ", 2)
            if (
                addr == host.encode()
                and re.fullmatch(rb"[0-9a-fA-F]{12,32}", serial)
                and 1 <= len(name) <= 32
                and name.decode().isprintable()
            ):
                return "evse"
    except ValueError:
        # Neplatne UTF-8 nebo nekompletni odpoved.
        return None
    return None


class _Replies(asyncio.DatagramProtocol):
    """Collect a bounded set of candidates for subsequent HTTP verification."""

    def __init__(
        self,
        network: IPv4Network,
        local: set[str],
        found: dict[str, str],
    ) -> None:
        self.network = network
        self.local = local
        self.found = found
        self.remaining = _MAX_PACKETS

    def datagram_received(self, data: bytes, addr: tuple[str, int]) -> None:
        """Use only the sender address, never an address from the payload."""
        if not self.remaining or len(self.found) >= _MAX_RESULTS:
            return
        self.remaining -= 1
        host, port = addr
        if host in self.local or host in self.found:
            return
        try:
            peer = IPv4Address(host)
        except ValueError:
            return
        if not self.network.network_address < peer < self.network.broadcast_address:
            return
        if kind := _device_type(data, host, port):
            self.found[host] = kind


async def _query(iface: IPv4Interface, local: set[str], found: dict[str, str]) -> None:
    """Send both protocol queries twice from the same ephemeral port."""
    loop = asyncio.get_running_loop()
    broadcast = str(iface.network.broadcast_address)
    try:
        async with asyncio.timeout(2.5):
            transport, _ = await loop.create_datagram_endpoint(
                lambda: _Replies(iface.network, local, found),
                family=socket.AF_INET,
                local_addr=(str(iface.ip), 0),
                allow_broadcast=True,
            )
            try:
                for _ in range(2):
                    for port, message in _QUERIES:
                        transport.sendto(message, (broadcast, port))
                    await asyncio.sleep(_INTERVAL)
            finally:
                transport.close()
    except OSError:
        # Rozhrani muze zmizet, pripadne kontejner nema povoleny broadcast.
        return


async def discover(interfaces: list[IPv4Interface]) -> dict[str, str]:
    """Return candidate IPs and device types on selected RFC 1918 subnets."""
    found: dict[str, str] = {}
    local = {str(iface.ip) for iface in interfaces}
    networks: dict[IPv4Network, IPv4Interface] = {}
    for iface in interfaces:
        network = iface.network
        if (
            isinstance(network, IPv4Network)
            and network.network_address < iface.ip < network.broadcast_address
            and any(network.subnet_of(block) for block in _PRIVATE_NETWORKS)
        ):
            networks.setdefault(network, iface)
    if networks:
        await asyncio.gather(*(_query(iface, local, found) for iface in networks.values()))
    return found
