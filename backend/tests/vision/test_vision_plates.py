import numpy as np

from watchdog_app.vision.capture import Image
from watchdog_app.vision.detector import Tracked
from watchdog_app.vision.plates import (
    PlateRead,
    PlateReader,
    PlateVotes,
    normalise,
)

FRAME = np.zeros((400, 600, 3), dtype=np.uint8)
VEHICLES = frozenset({"car"})


class ScriptedFinder:
    """Returns one scripted answer per call and records image sizes."""

    def __init__(self, *answers: list[PlateRead]) -> None:
        self._answers = list(answers)
        self.calls: list[tuple[int, ...]] = []

    def __call__(self, image: Image) -> list[PlateRead]:
        self.calls.append(image.shape)
        return self._answers.pop(0) if self._answers else []


def plate(text: str, confidence: float = 0.9) -> PlateRead:
    return PlateRead(
        text=text,
        confidence=confidence,
        box=(10, 20, 50, 30),
        detector_confidence=0.8,
    )


def car(track_id: int = 1) -> Tracked:
    return Tracked(
        label="car",
        confidence=0.9,
        box=(100, 200, 300, 350),
        track_id=track_id,
        model="m.pt",
    )


def read_times(reader: PlateReader, times: list[float]) -> list[str | None]:
    texts = []
    for now in times:
        tracks = reader.read(FRAME, [car()], now).tracks
        texts.append(tracks[1].text)
    return texts


def test_normalise_keeps_upper_case_letters_and_digits() -> None:
    assert normalise("ab-12 cd·") == "AB12CD"


def test_plate_is_set_only_when_two_reads_agree() -> None:
    finder = ScriptedFinder(
        [plate("AB12CD")], [plate("AB12CO")], [plate("AB12CD")]
    )
    reader = PlateReader(finder, VEHICLES)

    assert read_times(reader, [0.0, 1.0, 2.0]) == [None, None, "AB12CD"]


def test_heavier_agreed_text_wins() -> None:
    finder = ScriptedFinder(
        [plate("AB12CO", 0.3)],
        [plate("AB12CO", 0.3)],
        [plate("AB12CD", 0.9)],
        [plate("AB12CD", 0.9)],
    )
    reader = PlateReader(finder, VEHICLES)

    assert read_times(reader, [0.0, 1.0, 2.0, 3.0])[-1] == "AB12CD"


def test_plate_box_is_in_frame_coordinates_when_located() -> None:
    reader = PlateReader(ScriptedFinder([plate("AB12CD")]), VEHICLES)

    found = reader.read(FRAME, [car()], 0.0).tracks[1]
    later = reader.read(FRAME, [car()], 1.0).tracks[1]

    assert found.box == (110, 220, 150, 230)
    assert later.box is None


def test_stops_reading_a_settled_track_but_keeps_its_plate() -> None:
    finder = ScriptedFinder(*[[plate("AB12CD")]] * 10)
    reader = PlateReader(finder, VEHICLES)

    texts = read_times(reader, [float(second) for second in range(10)])

    assert len(finder.calls) == 3
    assert texts[-1] == "AB12CD"


def test_reads_are_throttled_and_bounded_per_frame() -> None:
    finder = ScriptedFinder()
    reader = PlateReader(finder, VEHICLES)
    cars = [car(track_id) for track_id in range(1, 6)]

    counts = []
    for now in (0.0, 0.01, 0.02, 0.03):
        reader.read(FRAME, cars, now)
        counts.append(len(finder.calls))

    assert counts == [2, 4, 5, 5]
    assert all(shape == (150, 200, 3) for shape in finder.calls)


def test_frame_without_vehicles_reports_a_plate_after_agreeing_reads() -> None:
    finder = ScriptedFinder([plate("AB12CD")], [plate("AB12CD")])
    reader = PlateReader(finder, VEHICLES)

    first = reader.read(FRAME, [], 0.0).standalone
    too_soon = reader.read(FRAME, [], 0.1).standalone
    second = reader.read(FRAME, [], 1.5).standalone

    assert first == too_soon == []
    assert [read.text for read in second] == ["AB12CD"]
    assert finder.calls == [FRAME.shape, FRAME.shape]


def test_frame_votes_reset_when_the_plate_leaves() -> None:
    finder = ScriptedFinder([plate("AB12CD")], [], [plate("AB12CD")])
    reader = PlateReader(finder, VEHICLES)

    results = [
        reader.read(FRAME, [], now).standalone for now in (0.0, 1.5, 3.0)
    ]

    assert results == [[], [], []]


def test_votes_forget_texts_that_were_not_read_for_long() -> None:
    votes = PlateVotes()
    votes.add("LEFT", 0.9)
    votes.add("STAYS", 0.9)
    for number in range(200):
        votes.add(f"NOISE{number}", 0.9)
        votes.add("STAYS", 0.9)

    assert votes.reads("LEFT") == 0
    assert votes.reads("NOISE199") == 1
    assert votes.plate == "STAYS"
    assert votes.reads("STAYS") == 201
