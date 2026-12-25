"""Turns what clients send into valid camera and rule settings."""

from typing import Any
from urllib.parse import urlsplit

from pydantic import BaseModel, ValidationError

from watchdog_app.addresses import OnvifAddress
from watchdog_app.domain import (
    AccountChanges,
    AccountInput,
    AlertRuleInput,
    CameraInput,
)
from watchdog_app.ports import ModelCatalog

REDACTED = "***"
"""What clients see instead of a camera's password."""


class InvalidInputError(ValueError):
    """Input that fails validation, with a message per field."""

    def __init__(self, fields: dict[str, str], message: str = "") -> None:
        super().__init__(message or "Some fields are not valid.")
        self.fields = fields


def parse_camera(data: object, catalog: ModelCatalog) -> CameraInput:
    """Return valid camera settings that use only models in the catalog."""
    camera_input = _validated(CameraInput, data)
    problems = {}
    if urlsplit(camera_input.url).password == REDACTED:
        problems["url"] = "Give the real password, or leave out the URL."
    unknown = sorted(set(camera_input.models) - catalog.names())
    if unknown:
        problems["models"] = f"Unknown models: {', '.join(unknown)}."
    if problems:
        raise InvalidInputError(problems)
    return camera_input


def parse_onvif_address(data: object) -> OnvifAddress:
    """Return the address of an ONVIF device whose streams are wanted."""
    url = _json_object(data).get("url")
    if not isinstance(url, str):
        raise InvalidInputError({"url": "This field is required."})
    try:
        address = OnvifAddress.parse(url)
    except ValueError as error:
        raise InvalidInputError({"url": _sentence(str(error))}) from None
    if address.password == REDACTED:
        raise InvalidInputError({"url": "Give the real password."})
    return address


def parse_rule(data: object) -> AlertRuleInput:
    """Return valid rule settings."""
    return _validated(AlertRuleInput, data)


def parse_account(data: object) -> AccountInput:
    """Return who to give access, and their role."""
    return _validated(AccountInput, data)


def parse_account_changes(data: object) -> AccountChanges:
    """Return an account's new role."""
    return _validated(AccountChanges, data)


def with_changes(stored: BaseModel, patch: object) -> dict[str, Any]:
    """Return a stored object's settings with a patch, not yet validated."""
    return stored.model_dump(exclude={"id"}) | _json_object(patch)


def _validated[M: BaseModel](model: type[M], data: object) -> M:
    try:
        return model.model_validate(_json_object(data))
    except ValidationError as error:
        raise InvalidInputError(_field_errors(error)) from None


def _json_object(data: object) -> dict[str, Any]:
    if not isinstance(data, dict):
        raise InvalidInputError({}, "Send a JSON object.")
    return data


def _field_errors(error: ValidationError) -> dict[str, str]:
    """Describe what is wrong with each top-level field, without values."""
    fields: dict[str, str] = {}
    for item in error.errors(include_url=False, include_input=False):
        name = str(item["loc"][0]) if item["loc"] else "body"
        fields.setdefault(name, _readable(item["type"], item["msg"]))
    return fields


def _readable(error_type: str, message: str) -> str:
    if error_type == "missing":
        return "This field is required."
    if error_type == "extra_forbidden":
        return "Unknown field."
    return _sentence(message.removeprefix("Value error, "))


def _sentence(message: str) -> str:
    return message[:1].upper() + message[1:] + "."
