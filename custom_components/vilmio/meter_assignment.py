"""Shared configuration for meter readings and the always available polling setting."""

from collections.abc import Mapping
from typing import Any

ROLE = "meter_role"
PARENT = "parent_meter"
LABEL = "meter_label"


def meter_assignment(options: Mapping[str, Any]) -> dict[str, str]:
    """Publish only the shared layout fields. Older meters are independent by default."""
    return {
        ROLE: options.get(ROLE, "main"),
        PARENT: options.get(PARENT, ""),
        LABEL: options.get(LABEL, ""),
    }
