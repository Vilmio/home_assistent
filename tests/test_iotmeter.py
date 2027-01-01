"""Protocol tests with an offline IoTMeter response in native wire units."""

import unittest

from vilmio_local.iotmeter import BINARY_SENSORS, SENSORS, parse

EXAMPLE = {
    "ID": "12345",
    "P1": 1180,
    "P2": 65236,  # -300 W
    "P3": 470,
    "U1": 231,
    "U2": 229,
    "U3": 232,
    "I1": 523,
    "I2": 65412,  # -1.24 A
    "I3": 210,
    "F1": 98,
    "F2": 95,
    "F3": 97,
    "E1tP": 1253400,
    "E2tP": 984200,
    "E3tP": 1102301,
    "E1tN": 0,
    "E2tN": 2150,
    "E3tN": 15,
    "E1dP": 412,
    "E2dP": 105,
    "E3dP": 230,
    "E1dN": 1,
    "E2dN": 2,
    "E3dN": 3,
    "EpDP": 1520,
    "EpDN": 830,
    "A": 0,
    "RELAY": 1,
    "WATTMETER_TIME": "01.10.26  14:32:05",
    "Pm": [2, 0],
}


class IoTMeterTest(unittest.TestCase):
    """Cover both current and legacy wire formats."""

    def test_measurements(self) -> None:
        result = parse(EXAMPLE, "12345")
        self.assertEqual(set(result), SENSORS.keys() | BINARY_SENSORS.keys())
        self.assertEqual(result["power"], 1350)
        self.assertEqual(result["power_l2"], -300)
        self.assertEqual(result["current_l1"], 5.23)
        self.assertEqual(result["current_l2"], -1.24)
        self.assertEqual(result["voltage_l3"], 232)
        self.assertEqual(result["power_factor_l1"], 98)
        self.assertEqual(result["energy_import"], 33399.01)
        self.assertEqual(result["energy_export"], 21.65)
        self.assertEqual(result["energy_import_today"], 7.47)
        self.assertEqual(result["energy_export_today"], 0.06)
        self.assertEqual(result["energy_import_yesterday"], 15.20)
        self.assertEqual(result["energy_export_yesterday"], 8.30)
        self.assertIs(result["ac_in"], False)
        self.assertIs(result["relay"], True)

    def test_minimal_response(self) -> None:
        data = {"ID": 12345, "P1": -1000, "P2": 65535, "P3": 300}
        result = parse(data, "12345")
        self.assertEqual(result["power"], -701)
        for key in ("relay", "energy_import", "voltage_l1", "current_l1"):
            self.assertIsNone(result[key])

    def test_register_limits(self) -> None:
        data = dict(EXAMPLE, P1=32767, P2=32768, P3=0, I3=-32768, E1tN=0xFFFFFFFF)
        result = parse(data, "12345")
        self.assertEqual(result["power"], -1)
        self.assertEqual(result["current_l3"], -327.68)
        self.assertEqual(result["energy_export"], (0xFFFFFFFF + 2165) / 100)

    def test_partial_counters_are_unknown(self) -> None:
        data = dict(EXAMPLE, E3dN=-1, E1tN=2**32, E1dP=True, RELAY=7)
        del data["E3tP"]
        result = parse(data, "12345")
        for key in (
            "energy_import",
            "energy_export",
            "energy_import_today",
            "energy_export_today",
            "relay",
        ):
            self.assertIsNone(result[key])
        self.assertEqual(result["power"], 1350)

    def test_invalid_or_uninitialized_response(self) -> None:
        for data in (
            [],
            {},
            {"ID": "12345", "P1": 100, "P2": 200},
            dict(EXAMPLE, ID="54321"),
            dict(EXAMPLE, ID=True),
            dict(EXAMPLE, ID=12345.0),
            dict(EXAMPLE, P1=True),
            dict(EXAMPLE, P2="200"),
            dict(EXAMPLE, P3=-32769),
            dict(EXAMPLE, P1=65536),
            dict(EXAMPLE, WATTMETER_TIME=0),
        ):
            with self.subTest(data=data), self.assertRaises(ValueError):
                parse(data, "12345")
