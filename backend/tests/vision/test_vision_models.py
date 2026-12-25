import logging
from pathlib import Path

import pytest
from vision_fakes import FakeModel, rows

from watchdog_app.config import Settings
from watchdog_app.vision.detector import ModelError, Predictor
from watchdog_app.vision.models import ModelFactory, ModelRegistry


class RecordingFactory:
    """Loads any file except those named `broken`, recording each path."""

    def __init__(self) -> None:
        self.paths: list[Path] = []

    def __call__(self, path: Path, device: str) -> Predictor:
        del device
        self.paths.append(path)
        if path.stem == "broken":
            raise RuntimeError("bad file")
        return FakeModel(path.name, rows())


@pytest.fixture
def dirs(tmp_path: Path) -> tuple[Path, Path]:
    builtin, user = tmp_path / "builtin", tmp_path / "user"
    builtin.mkdir()
    user.mkdir()
    return builtin, user


def registry(dirs: tuple[Path, Path], factory: ModelFactory) -> ModelRegistry:
    builtin, user = dirs
    settings = Settings(builtin_models_dir=builtin, models_dir=user)
    return ModelRegistry(settings, factory)


def test_lists_model_files_and_sees_new_ones(
    dirs: tuple[Path, Path],
) -> None:
    builtin, user = dirs
    (builtin / "a.pt").touch()
    (user / "notes.txt").touch()
    models = registry(dirs, RecordingFactory())
    assert models.names() == {"a.pt"}

    (user / "b.onnx").touch()

    assert models.names() == {"a.pt", "b.onnx"}


def test_user_model_replaces_builtin_of_the_same_name(
    dirs: tuple[Path, Path],
) -> None:
    builtin, user = dirs
    (builtin / "a.pt").touch()
    (user / "a.pt").touch()
    factory = RecordingFactory()
    models = registry(dirs, factory)

    infos = models.describe()

    assert [(info.name, info.builtin) for info in infos] == [("a.pt", False)]
    assert factory.paths == [(user / "a.pt").resolve()]


@pytest.mark.parametrize(
    "name", ["missing.pt", "../outside.pt", "user/a.pt", "a"]
)
def test_refuses_names_that_are_not_listed(
    dirs: tuple[Path, Path], name: str
) -> None:
    builtin, _ = dirs
    (builtin / "a.pt").touch()
    (builtin.parent / "outside.pt").touch()
    factory = RecordingFactory()
    models = registry(dirs, factory)

    with pytest.raises(ModelError, match="not found"):
        models.load(name)
    assert factory.paths == []


def test_loads_each_file_once(dirs: tuple[Path, Path]) -> None:
    (dirs[0] / "a.pt").touch()
    factory = RecordingFactory()
    models = registry(dirs, factory)

    assert models.load("a.pt") is models.load("a.pt")
    assert len(factory.paths) == 1


def test_describe_skips_a_broken_model_with_a_warning(
    dirs: tuple[Path, Path], caplog: pytest.LogCaptureFixture
) -> None:
    (dirs[1] / "broken.pt").touch()
    (dirs[1] / "good.pt").touch()
    models = registry(dirs, RecordingFactory())

    with caplog.at_level(logging.WARNING):
        infos = models.describe()

    assert [info.name for info in infos] == ["good.pt"]
    assert infos[0].labels == ("person", "car")
    assert "broken.pt" in caplog.text
    with pytest.raises(ModelError, match=r"broken\.pt cannot be loaded"):
        models.load("broken.pt")


def test_model_list_tries_a_broken_file_again_once_it_changed(
    dirs: tuple[Path, Path],
) -> None:
    broken = dirs[1] / "broken.pt"
    broken.touch()
    factory = RecordingFactory()
    models = registry(dirs, factory)

    assert models.describe() == models.describe() == []
    assert len(factory.paths) == 1

    broken.write_bytes(b"another attempt")
    models.describe()
    assert len(factory.paths) == 2


def test_camera_gets_a_model_once_the_reason_for_its_failure_is_gone(
    dirs: tuple[Path, Path],
) -> None:
    (dirs[1] / "large.pt").touch()
    full = True

    def load(path: Path, _device: str) -> Predictor:
        if full:
            raise RuntimeError("/secret/path: the GPU is full")
        return FakeModel(path.name, rows())

    models = registry(dirs, load)
    with pytest.raises(ModelError, match="The log says why") as failure:
        models.load("large.pt")
    full = False

    assert "secret" not in str(failure.value)
    assert models.load("large.pt")
    assert [info.name for info in models.describe()] == ["large.pt"]
