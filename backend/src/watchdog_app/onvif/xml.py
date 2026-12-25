"""Parses XML that devices send."""

from xml.etree.ElementTree import (
    Element,
    ParseError,
    TreeBuilder,
    XMLParser,
    fromstring,
)


class InvalidXmlError(ValueError):
    """Text that is not acceptable XML."""


class _Builder(TreeBuilder):
    """Builds elements, but refuses document type declarations."""

    def doctype(self, *_declaration: str | None) -> None:
        """Stop before the declaration can define anything."""
        raise InvalidXmlError("a document type declaration is not allowed")


def parse_xml(text: bytes) -> Element:
    """Return the root element, or raise `InvalidXmlError`.

    SOAP forbids document type declarations, and they are the only way to
    make a small text expand into a huge one. The parser looks for them, as
    only it knows how the text is encoded.
    """
    try:
        # Never loads anything from outside the text.
        return fromstring(  # noqa: S314
            text,
            XMLParser(target=_Builder()),  # noqa: S314
        )
    except (ParseError, LookupError, ValueError) as error:
        raise InvalidXmlError(str(error)) from None
