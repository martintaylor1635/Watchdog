"""Serves the built front-end."""

from pathlib import Path

from tornado.web import StaticFileHandler

INDEX = "index.html"
ASSETS = "assets/"
"""Files here have content hashes in their names, so they never change."""


class FrontendHandler(StaticFileHandler):
    """Serves files, and index.html for the routes of the browser app."""

    def parse_url_path(self, url_path: str) -> str:
        """Fall back to index.html, except for missing assets."""
        if (
            url_path.startswith(ASSETS)
            or (Path(self.root) / url_path).is_file()
        ):
            return url_path
        return INDEX

    def set_extra_headers(self, path: str) -> None:
        """Cache hashed assets for good and index.html not at all."""
        if path.startswith(ASSETS):
            self.set_header(
                "Cache-Control", "public, max-age=31536000, immutable"
            )
        elif path == INDEX:
            self.set_header("Cache-Control", "no-store")
