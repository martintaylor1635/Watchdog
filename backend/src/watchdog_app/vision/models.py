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
        for name, (path, builtin) in sorted(self._scan().items()):
            try:
                model = self._instance(path.resolve(), retry=False)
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
        # The reason for an earlier failure, such as a full GPU, may be gone.
        return self._instance(found[0].resolve(), retry=True)

    def _instance(self, path: Path, *, retry: bool) -> Predictor:
        """Return a file's model, loading it on first use.

        Without `retry`, a file that failed is left alone until it changes:
        every request for the model list asks for every file, and cameras
        that start meanwhile have to wait.
        """
        with self._loading:
            if path not in self._loaded:
                if not retry:
                    self._raise_known_failure(path)
                self._loaded[path] = self._load_file_noting_failure(path)
            return self._loaded[path]

    def _raise_known_failure(self, path: Path) -> None:
        version, reason = self._failed.get(path, (None, ""))
        if reason and version == _version(path):
            raise ModelError(reason)

    def _load_file_noting_failure(self, path: Path) -> Predictor:
        version = _version(path)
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
            # The message becomes the camera's status, which viewers see; the
            # library's own can hold paths of the server.
            log.exception("Cannot load model %s", path)
            raise ModelError(
                f"Model {path.name} cannot be loaded. The log says why."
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
