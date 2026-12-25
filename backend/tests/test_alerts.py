from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest

from app_harness import detection, frame
from watchdog_app.alerts import AlertEngine
from watchdog_app.domain import AlertRule, Detection

START = datetime(2026, 12, 24, 12, 0, tzinfo=UTC)
CAMERA = "cam1"


@dataclass(frozen=True)
class Case:
    rule: dict[str, Any]
    steps: list[tuple[float, list[Detection]]]
    """Seconds after the start, and what the camera sees then."""
    fired: list[int]
    """How many matches each step yields."""


def rule(**fields: Any) -> AlertRule:
    defaults: dict[str, Any] = {"id": "r1", "name": "Cars", "labels": ["car"]}
    return AlertRule.model_validate(defaults | fields)


CASES = {
    "once per track, however long it stays": Case(
        {"cooldown_seconds": 5},
        [
            (0, [detection(track_id=1)]),
            (1, [detection(track_id=1)]),
            (40, [detection(track_id=1)]),
        ],
        [1, 0, 0],
    ),
    "cooldown suppresses a new track, which fires when it ends": Case(
        {"cooldown_seconds": 30},
        [
            (0, [detection(track_id=1)]),
            (10, [detection(track_id=1), detection(track_id=2)]),
            (30, [detection(track_id=1), detection(track_id=2)]),
            (31, [detection(track_id=2)]),
        ],
        [1, 0, 1, 0],
    ),
    "untracked detections use the cooldown only": Case(
        {"cooldown_seconds": 30},
        [
            (0, [detection(), detection()]),
            (29.9, [detection()]),
            (30, [detection()]),
        ],
        [1, 0, 1],
    ),
    "each plate has its own cooldown": Case(
        {"cooldown_seconds": 30},
        [
            (0, [detection(plate="AB12CD")]),
            (1, [detection(plate="XY98ZZ"), detection(plate="AB12CD")]),
        ],
        [1, 1],
    ),
    "plate globs ignore case, spaces and hyphens": Case(
        {"plates": ["ab 12-*"], "cooldown_seconds": 0},
        [
            (0, [detection(plate="AB12CD")]),
            (1, [detection(plate="XAB12")]),
            (2, [detection(plate=None)]),
        ],
        [1, 0, 0],
    ),
    "star needs a plate that was read": Case(
        {"plates": ["*"], "cooldown_seconds": 0},
        [
            (0, [detection(track_id=1)]),
            (1, [detection(track_id=1, plate="Z9")]),
        ],
        [0, 1],
    ),
    "label, confidence and camera must match": Case(
        {"camera_ids": [CAMERA], "min_confidence": 0.6},
        [
            (0, [detection(label="person")]),
            (1, [detection(confidence=0.59)]),
            (2, [detection(confidence=0.6)]),
        ],
        [0, 0, 1],
    ),
    "other cameras are ignored": Case(
        {"camera_ids": ["elsewhere"]},
        [(0, [detection()])],
        [0],
    ),
    "a disabled rule never fires": Case(
        {"enabled": False},
        [(0, [detection()])],
        [0],
    ),
    "a clock that goes backwards does not silence a rule": Case(
        {"cooldown_seconds": 30},
        [(100, [detection()]), (50, [detection()]), (60, [detection()])],
        [1, 1, 0],
    ),
    "a track that vanished long ago is forgotten": Case(
        {"cooldown_seconds": 1},
        [
            (0, [detection(track_id=7)]),
            (600, [detection(track_id=7)]),
        ],
        [1, 1],
    ),
}


@pytest.mark.parametrize("case", CASES.values(), ids=CASES.keys())
def test_rule_fires(case: Case) -> None:
    engine = AlertEngine([rule(**case.rule)])
    fired = [
        len(
            engine.evaluate(
                frame(
                    CAMERA,
                    *seen,
                    captured_at=START + timedelta(seconds=seconds),
                )
            )
        )
        for seconds, seen in case.steps
    ]
    assert fired == case.fired


def test_edited_rule_applies_to_the_next_frame() -> None:
    engine = AlertEngine([rule(cooldown_seconds=0)])
    assert engine.evaluate(frame(CAMERA, detection(), captured_at=START))

    engine.set_rules([rule(cooldown_seconds=0, labels=["person"])])

    assert not engine.evaluate(frame(CAMERA, detection(), captured_at=START))
