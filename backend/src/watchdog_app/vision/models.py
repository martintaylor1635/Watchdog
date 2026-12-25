"""The detection models that cameras can use."""

import logging
import threading
from collections.abc import Callable
from pathlib import Path

from watchdog_app.config import Settings
from watchdog_app.domain import ModelInfo
from watchdog_app.vision.detector import ModelError, Predictor, YoloModel

log = logging.getLogger(__name__)

MODEL_SUFFIXES = frozenset({".pt", ".onnx"})

ModelFactory = Callable[[Path, str], Predictor]


type FileVersion = tuple[int, int]
"""When a file last changed, and its size."""


class ModelRegistry:
    """Finds model files and keeps one loaded instance of each."""

    def __init__(
        self, settings: Settings, factory: ModelFactory = YoloModel
    ) -> None:
        self._builtin_dir = settings.builtin_models_dir
        self._user_dir = settings.models_dir
        self._device = settings.device
        self._factory = factory
        self._loaded: dict[Path, Predictor] = {}
        self._failed: dict[Path, tuple[FileVersion | None, str]] = {}
        """The version that could not be loaded, and why."""
        self._loading = threading.Lock()

    def names(self) -> frozenset[str]:
        """Return the available model names without loading any model."""
        return frozenset(self._scan())

    def describe(self) -> list[ModelInfo]:
        """Return every usable detection model with its labels."""
        infos = []
        for name, (_, builtin) in sorted(self._scan().items()):
            try:
                model = self.load(name)
            except ModelError as error:
                log.warning("Skipping model %s: %s", name, error)
                continue
            labels = tuple(model.labels[key] for key in sorted(model.labels))
            infos.append(ModelInfo(name=name, labels=labels, builtin=builtin))
        return infos

    def load(self, name: str) -> Predictor:
        """Return the shared instance of a model, or raise `ModelError`."""
        found = self._scan().get(name)
        if found is None:
            raise ModelError(
                f"Model {name} was not found. Put it in {self._user_dir} "
                "or choose another model."
            )
        path = found[0].resolve()
        with self._loading:
            if path not in self._loaded:
                self._loaded[path] = self._load_unless_failed(path)
            return self._loaded[path]

    def _load_unless_failed(self, path: Path) -> Predictor:
        """Load a file, but not again if it failed and has not changed.

        Every request for the model list asks for every file, and cameras
        that start meanwhile have to wait.
        """
        version = _version(path)
        failed_version, reason = self._failed.get(path, (None, ""))
        if reason and failed_version == version:
            raise ModelError(reason)
        try:
            return self._load_file(path)
        except ModelError as error:
            self._failed[path] = (version, str(error))
            raise

    def _load_file(self, path: Path) -> Predictor:
        try:
            return self._factory(path, self._device)
        except ModelError:
            raise
        except Exception as error:
            log.exception("Cannot load model %s", path)
            raise ModelError(
                f"Model {path.name} cannot be loaded: {error}"
            ) from error

    def _scan(self) -> dict[str, tuple[Path, bool]]:
        """Map each model name to its file and whether it is built in.

        Only names listed here are ever loaded, so a name cannot reach
        outside the model directories. User files replace built-ins.
        """
        found: dict[str, tuple[Path, bool]] = {}
        for directory, builtin in (
            (self._builtin_dir, True),
            (self._user_dir, False),
        ):
            if directory.is_dir():
                for path in sorted(directory.iterdir()):
                    if (
                        path.suffix.lower() in MODEL_SUFFIXES
                        and path.is_file()
                    ):
                        found[path.name] = (path, builtin)
        return found


def _version(path: Path) -> FileVersion | None:
    try:
        status = path.stat()
    except OSError:
        return None
    return status.st_mtime_ns, status.st_size
