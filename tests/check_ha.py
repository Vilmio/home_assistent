"""Exercise the actual HA config flow and platforms with four isolated loopback devices."""

import asyncio
import json
import secrets
import shutil
import sys
import tempfile
from ipaddress import ip_address
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

from homeassistant import bootstrap, loader
from homeassistant.config_entries import ConfigEntries, ConfigEntryState
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import device_registry, entity_registry, translation
from homeassistant.helpers.service_info.dhcp import DhcpServiceInfo
from homeassistant.helpers.service_info.zeroconf import ZeroconfServiceInfo
from homeassistant.setup import async_setup_component
from simulators import devices

ROOT = Path(__file__).resolve().parents[1]
DOMAIN = "vilmio"
EVSE, METER, ROUTER, SECOND = "127.0.0.1", "127.0.0.2", "127.0.0.3", "127.0.0.4"


async def run(folder):
    hass = HomeAssistant(folder)
    hass.config.skip_pip = True
    async with devices() as lab:
        try:
            loader.async_setup(hass)
            hass.config_entries = ConfigEntries(hass, {})
            assert await bootstrap.async_load_base_functionality(hass)
            for domain in (
                "homeassistant",
                "network",
                "sensor",
                "binary_sensor",
                "select",
                "number",
                "switch",
            ):
                assert await async_setup_component(hass, domain, {}), domain
            await hass.async_start()
            integration = await loader.async_get_integration(hass, DOMAIN)
            assert integration.name == "IoTMeter"
            await check_panel()
            await check(hass, lab)
        finally:
            await hass.async_stop(force=True)


async def check_panel():
    """Unloading one of several entries must keep the panel and cards available."""
    from custom_components.vilmio.dashboard import (
        PANEL,
        SCRIPTS,
        VERSION,
        async_setup_dashboard,
        async_unload_dashboard,
    )
    from homeassistant.components import frontend

    register = AsyncMock()
    modules = set()
    instance = SimpleNamespace(
        data={frontend.DATA_EXTRA_MODULE_URL: modules},
        config=SimpleNamespace(components={"frontend"}),
        http=SimpleNamespace(async_register_static_paths=register),
        bus=Mock(),
    )
    expected = {f"/vilmio-static/{name}?v={VERSION}" for name in SCRIPTS}
    await asyncio.gather(*(async_setup_dashboard(instance, key) for key in ("first", "second")))
    assert modules == expected
    assert instance.data[frontend.DATA_PANELS][PANEL].sidebar_title == "IoTMeter"
    await async_unload_dashboard(instance, "first")
    assert frontend.async_panel_exists(instance, PANEL)
    assert modules == expected
    await async_unload_dashboard(instance, "second")
    assert not frontend.async_panel_exists(instance, PANEL) and not modules
    await async_setup_dashboard(instance, "third")
    assert frontend.async_panel_exists(instance, PANEL) and modules == expected
    assert register.await_count == len(SCRIPTS)
    await async_unload_dashboard(instance, "third")
    assert not modules
    print("IoTMeter name, shared panel and card registration, unload and reload OK")


async def check(hass, lab):
    from custom_components.vilmio import config_flow, coordinator, diagnostics
    from test_sessions import check_sessions

    flow = hass.config_entries.flow

    def entities(entry):
        return {
            e.unique_id.removeprefix(entry.unique_id + "_"): e.entity_id
            for e in entity_registry.async_entries_for_config_entry(
                entity_registry.async_get(hass), entry.entry_id
            )
        }

    async def loaded(result, count):
        assert result["type"] == "create_entry", result.get("errors")
        await hass.async_block_till_done()
        entry = result["result"]
        assert entry.state is ConfigEntryState.LOADED, entry.state
        assert len(entities(entry)) == count, entities(entry)
        assert (
            len(
                device_registry.async_entries_for_config_entry(
                    device_registry.async_get(hass), entry.entry_id
                )
            )
            == 1
        )
        report = json.dumps(await diagnostics.async_get_config_entry_diagnostics(hass, entry))
        assert not any(v in report for v in (lab.key, entry.data["host"], entry.data["serial"]) if v)
        return entry

    async def start(data, source="user"):
        return await flow.async_init(DOMAIN, context={"source": source}, data=data)

    async def submit(result, data):
        return await flow.async_configure(result["flow_id"], data)

    def state(entry, key):
        return hass.states.get(entities(entry)[key]).state

    async def refresh(entry):
        await entry.runtime_data.async_refresh()
        await hass.async_block_till_done()

    async def act(domain, service, name, **data):
        await hass.services.async_call(
            domain, service, {"entity_id": entities(evse)[name], **data}, blocking=True
        )

    def interval(entry, expected):
        number = hass.states.get(entities(entry)["polling_interval"])
        assert float(number.state) == expected
        assert number.attributes["unit_of_measurement"] == "s"
        assert number.attributes["min"] == 2
        item = entity_registry.async_get(hass).async_get(number.entity_id)
        assert item.device_id == device_id(entry)
        assert item.entity_category == "config"
        assert entry.runtime_data.update_interval.total_seconds() == expected
        assert entry.options.get("polling_interval", 10) == expected

    async def set_interval(entry, seconds):
        await hass.services.async_call(
            "number",
            "set_value",
            {"entity_id": entities(entry)["polling_interval"], "value": seconds},
            blocking=True,
        )
        interval(entry, seconds)

    lab.key = secrets.token_urlsafe(24)
    with patch.object(
        config_flow, "discover", return_value={EVSE: "evse", METER: "iotmeter", ROUTER: "iotmeter"}
    ):
        r = await start(None)
        assert r["step_id"] == "user"
        assert {o["value"] for o in r["data_schema"].schema["device"].config["options"]} == {EVSE, METER}
        r = await submit(r, {"host": "https://example.org"})
        assert r["errors"] == {"host": "invalid_host"}
        r = await submit(r, {"device": EVSE})
        assert r["step_id"] == "confirm"
        for data in ({}, {"api_key": "wrong"}):
            r = await submit(r, data)
            assert r["errors"] == {"api_key": "invalid_auth"}
        evse = await loaded(await submit(r, {"api_key": lab.key}), 13)
        r = await start(None)
        assert {o["value"] for o in r["data_schema"].schema["device"].config["options"]} == {METER}
        r = await submit(r, {"device": METER})
        meter = await loaded(await submit(r, {}), 22)
        assert set(meter.data) == {"kind", "host", "serial"}
        assert meter.unique_id != evse.unique_id
        assert float(state(meter, "power")) == 1350
        assert float(state(meter, "energy_import")) == 33399.01

    await check_sessions(hass, evse, entities(evse)["state"], entities(meter)["power"])

    dhcp = DhcpServiceInfo(ip=ROUTER, hostname="pv-router-01234", macaddress="AAAAAAAAAAAA")
    r = await start(dhcp, "dhcp")
    assert r["step_id"] == "confirm"
    router = await loaded(await submit(r, {}), 16)
    assert float(state(router, "boiler_power")) == 1450
    assert float(state(router, "inverter_soc")) == 78
    assert state(router, "ac_in") == "on"
    station = device_registry.async_entries_for_config_entry(device_registry.async_get(hass), evse.entry_id)[
        0
    ]
    assert hass.states.get(entities(meter)["power"]).attributes["paired_evse"] == [station.id]
    assert entity_registry.async_get(hass).async_get(entities(evse)["power"]).translation_key == "power"
    # When a replacement inherits an IP, only a single verified entry is eligible.
    other = SimpleNamespace(
        entry_id="removed",
        unique_id="evse:98765",
        data={"host": EVSE, "kind": "evse"},
        disabled_by=None,
        state=ConfigEntryState.SETUP_RETRY,
        runtime_data=SimpleNamespace(last_update_success=True),
    )
    with patch.object(ConfigEntries, "async_entries", return_value=[other, evse]):
        assert meter.runtime_data.station_links() == ([station.id], False)
        other.state = ConfigEntryState.LOADED
        assert meter.runtime_data.station_links() == ([], True)
    with (
        patch.object(coordinator, "monotonic", return_value=meter.runtime_data._links_expire + 1),
        patch.object(coordinator, "paired_stations", side_effect=coordinator.DeviceError),
    ):
        await refresh(meter)
        attrs = hass.states.get(entities(meter)["power"]).attributes
        assert attrs["pairing_uncertain"] and attrs["paired_evse"] == []
        assert float(state(meter, "power")) == 1350
    meter.runtime_data._next_links = 0
    await refresh(meter)
    assert meter.runtime_data.station_links() == ([station.id], False)
    for role, entity_id in entities(router).items():
        assert hass.states.get(entity_id).attributes["pvrouter_role"] == role
    for role, entity_id in entities(meter).items():
        attrs = hass.states.get(entity_id).attributes
        assert attrs["iotmeter_role"] == role and "vilmio_role" not in attrs
    for entity_id in (*entities(router).values(), *entities(evse).values()):
        assert "iotmeter_role" not in hass.states.get(entity_id).attributes
    assert (await start(dhcp, "dhcp"))["reason"] == "already_configured"
    print("Discovery, manual validation, 51 entities, diagnostics, separation of identical serials OK")

    def assignments(entry):
        return hass.states.get(entities(entry)["power"]).attributes

    def device_id(entry):
        return device_registry.async_entries_for_config_entry(
            device_registry.async_get(hass), entry.entry_id
        )[0].id

    from custom_components.vilmio.meter_roles import validate_assignment

    assert config_flow.VilmioConfigFlow.async_supports_options_flow(meter)
    assert not config_flow.VilmioConfigFlow.async_supports_options_flow(evse)
    assert assignments(meter)["meter_role"] == "main"
    assert assignments(meter)["parent_meter"] == ""
    with patch.object(config_flow, "discover", return_value={SECOND: "iotmeter"}):
        r = await submit(await start(None), {"device": SECOND})
        assert r["description_placeholders"]["kind"] == "iotmeter"
        r = await submit(r, {"meter_role": "pump"})
        assert r["errors"] == {"base": "invalid_parent"}
        parent = device_id(meter)
        assignment = {"meter_role": "pump", "parent_meter": parent, "meter_label": " Tepelné čerpadlo "}
        second = await loaded(await submit(r, assignment), 22)
        assert assignments(second)["paired_evse"] == []
        assert assignments(second)["parent_meter"] == parent
        assert assignments(second)["meter_label"] == "Tepelné čerpadlo"
        assert assignments(second)["meter_role"] == "pump"
        assert float(state(second, "power")) == 960
        assert float(state(meter, "power")) == 1350
    for target in (device_id(second), station.id, device_id(router), "missing"):
        assert validate_assignment(hass, {**assignment, "parent_meter": target}, second)[1] == {
            "base": "invalid_parent"
        }
    assert validate_assignment(hass, {**assignment, "parent_meter": device_id(second)}, meter)[1] == {
        "meter_role": "has_children"
    }
    for entry in (evse, meter, second, router):
        interval(entry, 10)
    with patch.object(lab, "write", wraps=lab.write) as command:
        await set_interval(router, 30)
        hass.config_entries.async_update_entry(router, pref_disable_polling=True)
        assert await hass.config_entries.async_reload(router.entry_id)
        await hass.async_block_till_done()
        disabled_count = lab.reads["pvrouter"]
        await set_interval(router, 2)
        previous = dict(second.options)
        hass.config_entries.async_update_entry(second, options={**previous, "polling_interval": 1})
        await hass.async_block_till_done()
        assert await hass.config_entries.async_reload(second.entry_id)
        await hass.async_block_till_done()
        interval(second, 2)
        assert second.options == {**previous, "polling_interval": 2}
        assert assignments(second)["meter_label"] == "Tepelné čerpadlo"
        assert assignments(second)["parent_meter"] == parent
        assert second.options["meter_role"] == "pump"
        interval(meter, 10)
        interval(evse, 10)
        await set_interval(meter, 2)
        await set_interval(evse, 2)
        before = lab.reads.copy()
        async with asyncio.timeout(9):
            while any(lab.reads[key] - before[key] < 2 for key in ("iotmeter", "second", "evse")):
                await asyncio.sleep(0.1)
        assert lab.reads["pvrouter"] == disabled_count
        await set_interval(router, 30)
        hass.config_entries.async_update_entry(router, pref_disable_polling=False)
        assert await hass.config_entries.async_reload(router.entry_id)
        await hass.async_block_till_done()
        await set_interval(evse, 5)
        await set_interval(meter, 60)
        await set_interval(second, 30)
        for seconds in (0, 1, 2.5, 61):
            try:
                await set_interval(second, seconds)
                raise AssertionError("Invalid polling interval accepted")
            except (HomeAssistantError, ValueError):
                interval(second, 30)
        command.assert_not_called()
    print("Legacy 1 s migrated to 2 s, two meters and EVSE at 2 s, invalid intervals rejected, no writes OK")
    # Bring the integration up while the submeter is unreachable or has changed identity.
    lab.second["ID"] = "other"
    assert await hass.config_entries.async_reload(second.entry_id)
    await hass.async_block_till_done()
    assert state(second, "power") == "unavailable"
    interval(second, 30)
    attrs = hass.states.get(entities(second)["polling_interval"]).attributes
    assert attrs["meter_role"] == "pump" and attrs["parent_meter"] == parent
    assert attrs["meter_label"] == "Tepelné čerpadlo"
    lab.second["ID"] = "67890"
    await refresh(second)
    assert float(state(second, "power")) == 960
    options = hass.config_entries.options
    r = await options.async_init(second.entry_id)
    assert r["step_id"] == "init"
    r = await options.async_configure(r["flow_id"], {**assignment, "meter_label": "x" * 41})
    assert r["errors"] == {"meter_label": "invalid_label"}
    for role in ("boiler", "other", "main"):
        data = {"meter_role": role, "meter_label": "Dílna" if role == "other" else ""}
        if role != "main":
            data["parent_meter"] = parent
        r = await options.async_configure(r["flow_id"], data)
        assert r["type"] == "create_entry", r.get("errors")
        await hass.async_block_till_done()
        interval(second, 30)
        assert assignments(second)["meter_role"] == role
        assert assignments(second)["meter_label"] == data["meter_label"]
        assert assignments(second)["parent_meter"] == data.get("parent_meter", "")
        attrs = hass.states.get(entities(second)["polling_interval"]).attributes
        for field in ("meter_role", "meter_label", "parent_meter"):
            assert attrs[field] == assignments(second)[field]
        if role != "main":
            r = await options.async_init(second.entry_id)
    assert await hass.config_entries.async_reload(second.entry_id)
    await hass.async_block_till_done()
    interval(second, 30)
    assert assignments(second)["meter_role"] == "main"
    await hass.config_entries.async_remove(second.entry_id)
    print("Two meters, EVSE, PVRouter, 73 entities, assignment, labels, cycle checks and live updates OK")
    found = ZeroconfServiceInfo(
        ip_address=ip_address(EVSE),
        ip_addresses=[ip_address(EVSE)],
        port=8000,
        hostname="evse-1.local.",
        type="_vilmio-evse._tcp.local.",
        name="evse-1._vilmio-evse._tcp.local.",
        properties={},
    )
    assert (await start(found, "zeroconf"))["reason"] == "already_configured"
    assert state(evse, "state") == "charging"
    for role, entity_id in entities(evse).items():
        assert hass.states.get(entity_id).attributes["vilmio_role"] == role
    lab.evse.update(
        SESSION_CHARGE_S=5055,
        MID_STATUS=0,
        SESSION_MID=0,
        EVSE_STATE_EVSE=7,
        EVSE_AMPS_REAL=16,
        SESSION_USER="private",
    )
    await refresh(evse)
    attrs = hass.states.get(entities(evse)["state"]).attributes
    assert attrs["charging_minutes"] == 84 and attrs["charging_protocol"] == "ISO 15118-20"
    assert not attrs["power_measured"] and not attrs["session_measured"]
    assert attrs["offered_current"] == 16 and "private" not in repr(attrs)
    with patch.object(lab, "write", wraps=lab.write) as command:
        for amps in (10.9, 17):
            try:
                await act("number", "set_value", "manual_current", value=amps)
                raise AssertionError("Invalid manual current accepted")
            except (HomeAssistantError, ValueError):
                pass
        # A limit may disappear after the last poll but before the service call.
        del lab.evse["BAL_EVSE_MAX_A"]
        try:
            await act("number", "set_value", "manual_current", value=16)
            raise AssertionError("Missing station limit ignored")
        except HomeAssistantError:
            pass
        await refresh(evse)
        assert state(evse, "manual_current") == "unavailable"
        lab.evse.update(BAL_EVSE_MAX_A=0, EVSE_EVSE_STATE_EXT=7, WHY="new_fault_code")
        await refresh(evse)
        assert state(evse, "manual_current") == "unavailable"
        assert state(evse, "fault") == "on"
        del lab.evse["WHY"]
        await refresh(evse)
        assert state(evse, "fault") == "on"
        lab.evse.update(BAL_EVSE_MAX_A=16, EVSE_EVSE_STATE_EXT=4, WHY="charging")
        await refresh(evse)
        assert state(evse, "fault") == "off"
        lab.evse.update(STM32_ONLINE=0)
        for service in ("turn_off", "turn_on"):
            try:
                await act("switch", service, "charging_allowed")
                raise AssertionError("Offline command accepted")
            except HomeAssistantError:
                pass
        command.assert_not_called()
        lab.evse.update(STM32_ONLINE=1)
        await refresh(evse)
    print("EVSE invalid current, missing limits, fault precedence and offline interlock OK")
    for mode in ("eco", "manual", "plan", "fast"):
        await act("select", "select_option", "mode", option=mode)
        assert state(evse, "mode") == mode
    for amps in (6, 11, 16):
        await act("number", "set_value", "manual_current", value=amps)
        assert float(state(evse, "manual_current")) == amps
    for command, expected, raw in (("turn_off", "off", 57), ("turn_on", "on", 56)):
        await act("switch", command, "charging_allowed")
        assert state(evse, "charging_allowed") == expected and lab.evse["EVSE_MISC_CONTROL"] == raw
    lab.evse.update(STM32_ONLINE=0, WHY="offline")
    await refresh(evse)
    assert [state(evse, k) for k in ("power", "reason", "mode")] == ["unavailable", "offline", "fast"]
    lab.evse.update(STM32_ONLINE=1, WHY="charging")
    await refresh(evse)
    assert state(evse, "state") == "charging"
    lab.iotmeter["ID"] = "other"
    await refresh(meter)
    assert state(meter, "power") == "unavailable"
    interval(meter, 60)
    lab.iotmeter["ID"] = "12345"
    await refresh(meter)
    assert float(state(meter, "power")) == 1350
    for language in ("cs", "en"):
        texts = await translation.async_get_translations(hass, language, "entity", [DOMAIN])
        for name in ("state", "reason", "mode"):
            entity = hass.states.get(entities(evse)[name])
            for option in entity.attributes["options"]:
                assert texts[f"component.vilmio.entity.{entity.domain}.{name}.state.{option}"]
        for entry in (meter, router):
            for key, eid in entities(entry).items():
                name = key if key == "polling_interval" else f"meter_{key}"
                assert texts[f"component.vilmio.entity.{eid.split('.')[0]}.{name}.name"]
    print("Controls, offline behavior, swapped device, recovery, Czech and English OK")
    lab.key = secrets.token_urlsafe(24)
    try:
        await act("select", "select_option", "mode", option="eco")
        raise AssertionError("Rejected key accepted")
    except HomeAssistantError:
        pass
    await refresh(evse)
    flows = [f for f in flow.async_progress() if f["context"]["source"] == "reauth"]
    assert len(flows) == 1
    r = await submit(flows[0], {"api_key": "wrong"})
    assert r["errors"] == {"api_key": "invalid_auth"}
    r = await submit(r, {"api_key": lab.key})
    assert r["reason"] == "reauth_successful"
    await hass.async_block_till_done()
    r = await flow.async_init(DOMAIN, context={"source": "reconfigure", "entry_id": evse.entry_id})
    r = await submit(r, {"host": METER})
    assert r["errors"] == {"base": "different_device"}
    r = await submit(r, {"host": f"http://{EVSE}:8000/"})
    assert r["reason"] == "reconfigure_successful"
    await hass.async_block_till_done()
    assert evse.data["api_key"] == lab.key
    for entry, seconds in ((evse, 5), (meter, 60), (router, 30)):
        before = entities(entry)
        assert await hass.config_entries.async_reload(entry.entry_id)
        await hass.async_block_till_done()
        interval(entry, seconds)
        assert entities(entry) == before
        assert await hass.config_entries.async_unload(entry.entry_id)
        await hass.config_entries.async_remove(entry.entry_id)
    lab.key = None
    with patch.object(config_flow, "discover", return_value={}):
        r = await start(None)
        r = await submit(r, {"host": EVSE})
        entry = await loaded(await submit(r, {}), 13)
        assert "api_key" not in entry.data
        await hass.config_entries.async_remove(entry.entry_id)
    print("Reauth, reconfigure, reload, removal, keyless manual setup OK")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as folder:
        shutil.copytree(ROOT / "custom_components", Path(folder) / "custom_components")
        sys.path.insert(0, folder)
        asyncio.run(run(folder))
