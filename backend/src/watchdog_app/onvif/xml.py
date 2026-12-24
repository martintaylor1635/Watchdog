"""Parses XML that devices send."""

from xml.etree.ElementTree import Element, ParseError, fromstring


class InvalidXmlError(ValueError):
    """Text that is not acceptable XML."""


def parse_xml(text: bytes) -> Element:
    """Return the root element, or raise `InvalidXmlError`.

    SOAP forbids document type declarations, and they are the only way to
    make a small text expand into a huge one.
    """
    if b"<!DOCTYPE" in text:
        raise InvalidXmlError("a document type declaration is not allowed")
    try:
        # Never loads anything from outside the text.
        return fromstring(text)  # noqa: S314
    except (ParseError, LookupError, ValueError) as error:
        raise InvalidXmlError(str(error)) from None
