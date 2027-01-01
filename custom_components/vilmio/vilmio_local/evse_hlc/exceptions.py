"""Exceptions raised by the client."""


class EvseError(Exception):
    """Base class of all errors of this library."""


class EvseConnectionError(EvseError):
    """The station did not answer, or answered with something else than its API."""


class EvseAuthenticationError(EvseError):
    """The key is missing or not valid."""


class EvseCommandError(EvseError):
    """The station refused a command."""
