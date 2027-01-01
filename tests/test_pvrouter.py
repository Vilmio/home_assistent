"""Offline tests for the PV-router ESP32 HTTP payload."""

import unittest

from vilmio_local.pvrouter import BINARY_SENSORS, SENSORS, parse

# Vzor /updateData s pripojenym stridacem. Jeho klice jsou malymi pismeny.
EXAMPLE = {
    "ID": "01234",
    "WATTMETER_TIME": "01.07.26  11:22:33",
    "I1": 68,
    "U1": 231,
    "P1": -125,
    "E1_P": 123456,
    "E1_N": 9876,
    "E1_P_day": 42,
    "E1_N_day": 301,
    "P_REGULATION": 65389,
    "I_TUV": 630,
    "P_TUV": 1450,
    "E_TUV": 112233,
    "E_TUV_day": 65,
    "HDO": 1,
    "RELAY": 0,
    "type": "Goodwe",
    "status": 1,
    "id": "inverter",
    "soc": 78,
    "p1": 1575,
    "i1": 681,
    "u1": 232,
    "D": [],
    "M": [],
}


class PVRouterTests(unittest.TestCase):
    """Verify identity, units and optional telemetry."""

    def test_readings(self) -> None:
        values = parse(EXAMPLE, "01234")
        self.assertEqual(values.keys(), SENSORS.keys() | BINARY_SENSORS.keys())
        self.assertEqual(
            values,
            {
                "power": -125,
                "voltage_l1": 231,
                "current_l1": 0.68,
                "energy_import": 1234.56,
                "energy_export": 98.76,
                "energy_import_today": 0.42,
                "energy_export_today": 3.01,
                "regulation_power": -147,
                "boiler_power": 1450,
                "boiler_current": 6.3,
                "boiler_energy": 1122.33,
                "boiler_energy_today": 0.65,
                "inverter_soc": 78,
                "ac_in": True,
                "relay": False,
            },
        )

    def test_register_limits_and_reverse_heater_power(self) -> None:
        data = dict(EXAMPLE, P_REGULATION=32768, P_TUV=65535, P1=32767, E1_N=0xFFFFFFFF)
        values = parse(data, "01234")
        self.assertEqual(values["regulation_power"], -32768)
        self.assertEqual(values["boiler_power"], 0)
        self.assertEqual(values["power"], 32767)
        self.assertEqual(values["energy_export"], 42949672.95)

    def test_no_inverter_or_relay_at_boot(self) -> None:
        data = EXAMPLE.copy()
        for key in ("RELAY", "type", "status", "id", "soc", "p1", "i1", "u1"):
            del data[key]
        values = parse(data, "01234")
        self.assertIsNone(values["relay"])
        self.assertIsNone(values["inverter_soc"])
        self.assertIs(values["ac_in"], True)

    def test_inverter_disconnect_and_out_of_range(self) -> None:
        for status, soc in ((2, 78), (0, 78), (1, -1), (1, 101), (1, False), (1, None)):
            with self.subTest(status=status, soc=soc):
                values = parse(dict(EXAMPLE, status=status, soc=soc), "01234")
                self.assertIsNone(values["inverter_soc"])
                self.assertEqual(values["power"], -125)
        self.assertEqual(parse(dict(EXAMPLE, soc=0), "01234")["inverter_soc"], 0)

    def test_id_matching(self) -> None:
        for reported, expected in (("01234", "1234"), ("0", "0"), ("x1234", "x1234")):
            with self.subTest(reported=reported, expected=expected):
                with self.assertRaises(ValueError):
                    parse(dict(EXAMPLE, ID=reported), expected)
        self.assertIs(parse(dict(EXAMPLE, ID="1234"), "1234")["relay"], False)

    def test_malformed_meter_data(self) -> None:
        for update in (
            {"WATTMETER_TIME": 0},
            {"HDO": 2},
            {"RELAY": -1},
            {"P_REGULATION": 65536},
            {"P1": -32769},
            {"E_TUV": -1},
            {"E1_P": 1 << 32},
            {"I1": False},
            {"U1": "230"},
            {"P_TUV": None},
        ):
            with self.subTest(update=update):
                with self.assertRaises(ValueError):
                    parse(EXAMPLE | update, "01234")
        with self.assertRaises(ValueError):
            parse({"ID": "01234", "P1": 10}, "01234")
