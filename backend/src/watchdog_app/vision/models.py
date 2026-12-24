"""The detection models that cameras can use."""

import logging
import threading
from collections.abc import Callable
from pathlib import Path

from watchdog_app.config import Settings
from watchdog_app.domain import ModelInfo
from watchdog_app.vision.detector import ModelError, Predictor, YoloModel

logger = logging.getLogger(__name__)

MODEL_SUFFIXES = frozenset({".pt", ".onnx"})

ModelFactory = Callable[[Path, str], Predictor]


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
                logger.warning("Skipping model %s: %s", name, error)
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
                self._loaded[path] = self._load_file(path)
            return self._loaded[path]

    def _load_file(self, path: Path) -> Predictor:
        try:
            return self._factory(path, self._device)
        except ModelError:
            raise
        except Exception as error:
            logger.exception("Cannot load model %s", path)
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
