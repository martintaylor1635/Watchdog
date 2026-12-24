"""Interfaces between the web application and the vision pipeline."""

from collections.abc import Callable
from typing import Protocol

from watchdog_app.domain import AnalysedFrame, Camera, CameraStatus, ModelInfo

FrameListener = Callable[[AnalysedFrame], None]
StatusListener = Callable[[CameraStatus], None]


class CameraRunner(Protocol):
    """Runs analysis for cameras in background threads.

    Listeners are called from those threads. Once `stop` returns, no listener
    is called again for the run that was stopped.
    """

    def start(self, camera: Camera) -> None:
        """Start a camera, replacing any run with the same ID."""

    def stop(self, camera_id: str) -> None:
        """Stop a camera without waiting for its connection to close."""

    def close(self) -> None:
        """Stop every camera and wait briefly for the threads to end."""


class ModelCatalog(Protocol):
    """Lists the models that cameras can use."""

    def names(self) -> frozenset[str]:
        """Return the available model names without loading any model."""

    def describe(self) -> list[ModelInfo]:
        """Return every usable model with its labels.

        This loads models on first use, so call it off the event loop.
        """
