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
        if url_path.startswith(ASSETS):
            return url_path
        root = Path(self.root).resolve()
        try:
            file = (root / url_path).resolve()
        except ValueError:  # A null byte cannot be in any name.
            return INDEX
        # Checked first, or the answer tells which files the server has.
        if file.is_relative_to(root) and file.is_file():
            return url_path
        return INDEX

    def set_default_headers(self) -> None:
        """Keep other sites from showing the app and catching its clicks."""
        self.set_header("Content-Security-Policy", "frame-ancestors 'none'")
        self.set_header("X-Frame-Options", "DENY")

    def set_extra_headers(self, path: str) -> None:
        """Cache hashed assets for good and index.html not at all."""
        if path.startswith(ASSETS):
            self.set_header(
                "Cache-Control", "public, max-age=31536000, immutable"
            )
        elif path == INDEX:
            self.set_header("Cache-Control", "no-store")
