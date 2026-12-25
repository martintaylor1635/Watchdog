import pytest

from watchdog_app.config import Settings, load_settings


@pytest.mark.parametrize("labels", ["car, forklift,", '["car", "forklift"]'])
def test_vehicle_labels_are_a_list(
    monkeypatch: pytest.MonkeyPatch, labels: str
) -> None:
    monkeypatch.setenv("WATCHDOG_VEHICLE_LABELS", labels)

    assert load_settings(Settings).vehicle_labels == {"car", "forklift"}


def test_a_broken_list_is_named_in_plain_words(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("WATCHDOG_VEHICLE_LABELS", '["car"')

    with pytest.raises(SystemExit) as stopped:
        load_settings(Settings)

    assert "- WATCHDOG_VEHICLE_LABELS: " in str(stopped.value)
    assert "not a valid JSON list" in str(stopped.value)
