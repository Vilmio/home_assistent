"""Constants for the Vilmio integration."""

import logging

DOMAIN = "vilmio"
LOGGER = logging.getLogger(__package__)
CONF_POLLING_INTERVAL = "polling_interval"
DEFAULT_POLLING_INTERVAL = 10
MIN_POLLING_INTERVAL = 2
MAX_POLLING_INTERVAL = 60
CONF_KIND = "kind"
CONF_SERIAL = "serial"
