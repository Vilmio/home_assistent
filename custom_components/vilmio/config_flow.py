"""Discover local Vilmio products and verify their identity before authentication."""

import asyncio
from collections.abc import Mapping
from ipaddress import IPv4Interface
from typing import Any, override

import probatio
from homeassistant.components import network
from homeassistant.config_entries import ConfigEntry, ConfigFlow, ConfigFlowResult, OptionsFlow
from homeassistant.const import CONF_API_KEY, CONF_HOST
from homeassistant.core import callback
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.selector import (
    SelectSelector,
    SelectSelectorConfig,
    SelectSelectorMode,
    TextSelector,
    TextSelectorConfig,
    TextSelectorType,
)
from homeassistant.helpers.service_info.dhcp import DhcpServiceInfo
from homeassistant.helpers.service_info.zeroconf import ZeroconfServiceInfo
from yarl import URL

from .const import CONF_KIND, CONF_SERIAL, DOMAIN
from .meter_roles import meter_fields, validate_assignment
from .vilmio_local import Device, DeviceError, discover, identify, read_meter
from .vilmio_local.devices import local_address
from .vilmio_local.evse_hlc import EvseAuthenticationError, EvseClient, EvseError

KEY_FIELD = {
    probatio.Optional(probatio.Secret(CONF_API_KEY)): TextSelector(
        TextSelectorConfig(type=TextSelectorType.PASSWORD)
    )
}


def _address(value: str) -> str:
    """Accept an address pasted from a browser, but never arbitrary URLs."""
    value = value.strip()
    url = URL(value if "://" in value else "http://" + value)
    if url.scheme != "http" or url.user is not None or url.port not in (80, 8000):
        raise ValueError
    return local_address(url.host or "")


class VilmioConfigFlow(ConfigFlow, domain=DOMAIN):
    """One entry per physical product."""

    VERSION = 1

    _host: str
    _device: Device

    def __init__(self) -> None:
        self._found: dict[str, Device] = {}

    @classmethod
    @callback
    @override
    def async_supports_options_flow(cls, config_entry: ConfigEntry) -> bool:
        """Only IoTMeters can be assigned a measurement role."""
        return config_entry.data.get(CONF_KIND) == "iotmeter"

    @staticmethod
    @callback
    @override
    def async_get_options_flow(config_entry: ConfigEntry) -> OptionsFlow:
        """Edit the shared display assignment without reconnecting the meter."""
        return MeterOptionsFlow()

    async def _search(self) -> None:
        """Only contact devices that answered a matching local broadcast."""
        # Pri automatickem vyberu HA muze smerovat pres Ethernet a zarizeni byt na Wi-Fi.
        settings = await network.async_get_network(self.hass)
        interfaces = [
            IPv4Interface(f"{addr['address']}/{addr['network_prefix']}")
            for adapter in settings.adapters
            if adapter["enabled"]
            or (not settings.configured_adapters and adapter["name"].startswith(("eth", "en", "wl")))
            for addr in adapter["ipv4"]
        ]
        candidates = await discover(interfaces)
        session = async_get_clientsession(self.hass)
        limit = asyncio.Semaphore(8)

        async def verify(host: str, kind: str) -> None:
            try:
                async with limit:
                    device = await identify(session, host)
            except DeviceError:
                return
            if device.kind == kind and not self.hass.config_entries.async_entry_for_domain_unique_id(
                DOMAIN, device.uid
            ):
                self._found[host] = device

        await asyncio.gather(*(verify(host, kind) for host, kind in candidates.items()))

    @override
    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """List verified replies and always offer manual entry."""
        errors = {}
        if user_input is None:
            await self._search()
        else:
            entered = user_input.get(CONF_HOST, "").strip()
            host = entered or user_input.get("device", "")
            try:
                self._host = _address(host)
                self._device = await identify(async_get_clientsession(self.hass), self._host)
            except ValueError:
                errors[CONF_HOST] = "invalid_host"
            except DeviceError:
                errors["base"] = "cannot_connect"
            else:
                if not entered and self._found.get(host) != self._device:
                    return self.async_abort(reason="different_device")
                return await self._begin()
        schema: dict[Any, Any] = {}
        if self._found:
            options = [
                {"value": ip, "label": f"{device.title} ({ip})"}
                for ip, device in sorted(self._found.items(), key=lambda item: item[1].title)
            ]
            schema[probatio.Optional("device")] = SelectSelector(
                SelectSelectorConfig(options=options, mode=SelectSelectorMode.DROPDOWN)
            )
        field = probatio.Optional if self._found else probatio.Required
        schema[field(CONF_HOST)] = TextSelector()
        return self.async_show_form(step_id="user", data_schema=probatio.Schema(schema), errors=errors)

    @override
    async def async_step_dhcp(self, discovery_info: DhcpServiceInfo) -> ConfigFlowResult:
        """DHCP names are hints only."""
        return await self._passive(discovery_info.ip)

    @override
    async def async_step_zeroconf(self, discovery_info: ZeroconfServiceInfo) -> ConfigFlowResult:
        """Handle the Vilmio EVSE service."""
        return await self._passive(discovery_info.host, "evse")

    async def _passive(self, host: str, kind: str | None = None) -> ConfigFlowResult:
        try:
            self._host = local_address(host)
            self._device = await identify(async_get_clientsession(self.hass), self._host)
        except (ValueError, DeviceError):
            return self.async_abort(reason="cannot_connect")
        if kind and self._device.kind != kind:
            return self.async_abort(reason="different_device")
        return await self._begin()

    async def _begin(self) -> ConfigFlowResult:
        """Do not automatically move a station credential to another IP."""
        await self.async_set_unique_id(self._device.uid)
        if self._device.kind == "evse":
            self._abort_if_unique_id_configured()
        else:
            self._abort_if_unique_id_configured(updates={CONF_HOST: self._host})
        self.context["title_placeholders"] = {"name": self._device.title}
        return await self.async_step_confirm()

    async def _validate(self, user_input: Mapping[str, Any], previous: str = "") -> tuple[dict, dict]:
        device = self._device
        data = {CONF_HOST: self._host, CONF_KIND: device.kind, CONF_SERIAL: device.serial}
        session = async_get_clientsession(self.hass)
        try:
            if await identify(session, self._host) != device:
                return {}, {"base": "different_device"}
            if device.kind == "evse":
                key = user_input.get(CONF_API_KEY, "").strip() or previous
                if key:
                    if not key.isascii() or not key.isprintable():
                        return {}, {CONF_API_KEY: "invalid_auth"}
                    data[CONF_API_KEY] = key
                await EvseClient(self._host, session, key).get_status()
            else:
                await read_meter(session, self._host, device)
        except EvseAuthenticationError:
            return {}, {CONF_API_KEY: "invalid_auth"}
        except (DeviceError, EvseError):
            return {}, {"base": "cannot_connect"}
        return data, {}

    async def async_step_confirm(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """Verify the current device and its credentials on submission."""
        kind = self._device.kind
        errors = {}
        options = {}
        if user_input is not None:
            data, errors = await self._validate(user_input)
            if not errors and kind == "iotmeter":
                options, errors = validate_assignment(self.hass, user_input)
            if not errors:
                self._abort_if_unique_id_configured()
                return self.async_create_entry(title=self._device.title, data=data, options=options)
        fields = KEY_FIELD if kind == "evse" else {}
        if kind == "iotmeter":
            fields = meter_fields(self.hass)
        return self.async_show_form(
            step_id="confirm",
            data_schema=probatio.Schema(fields),
            description_placeholders={"name": self._device.title, "host": self._host, "kind": kind},
            errors=errors,
        )

    async def async_step_reconfigure(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """Check the device ID before reusing a credential, even for a user-entered address."""
        entry = self._get_reconfigure_entry()
        self._device = Device(entry.data[CONF_KIND], entry.data[CONF_SERIAL])
        errors = {}
        if user_input is not None:
            try:
                self._host = _address(user_input[CONF_HOST])
            except ValueError:
                errors[CONF_HOST] = "invalid_host"
            else:
                data, errors = await self._validate(user_input, entry.data.get(CONF_API_KEY, ""))
                if not errors:
                    return self.async_update_reload_and_abort(entry, data=data)
        fields = {probatio.Required(CONF_HOST, default=entry.data[CONF_HOST]): TextSelector()}
        if self._device.kind == "evse":
            fields.update(KEY_FIELD)
        return self.async_show_form(step_id="reconfigure", data_schema=probatio.Schema(fields), errors=errors)

    async def async_step_reauth(self, entry_data: Mapping[str, Any]) -> ConfigFlowResult:
        """Request a replacement key."""
        return await self.async_step_reauth_confirm()

    async def async_step_reauth_confirm(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """Replace the station key only after a successful read."""
        entry = self._get_reauth_entry()
        self._host = entry.data[CONF_HOST]
        self._device = Device(entry.data[CONF_KIND], entry.data[CONF_SERIAL])
        errors = {}
        if user_input is not None:
            data, errors = await self._validate(user_input)
            if not errors:
                return self.async_update_reload_and_abort(entry, data=data)
        return self.async_show_form(
            step_id="reauth_confirm",
            data_schema=probatio.Schema(KEY_FIELD),
            description_placeholders={"name": entry.title},
            errors=errors,
        )


class MeterOptionsFlow(OptionsFlow):
    """Update an existing meter's role and place in the house."""

    async def async_step_init(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """Keep connection settings and firmware configuration unchanged."""
        entry = self.config_entry
        if entry.data.get(CONF_KIND) != "iotmeter":
            return self.async_abort(reason="not_meter")
        errors = {}
        if user_input is not None:
            assignment, errors = validate_assignment(self.hass, user_input, entry)
            if not errors:
                return self.async_create_entry(title="", data={**entry.options, **assignment})
        return self.async_show_form(
            step_id="init",
            data_schema=probatio.Schema(meter_fields(self.hass, entry)),
            errors=errors,
        )
