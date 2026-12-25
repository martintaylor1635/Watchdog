"""Number plate reading by vote over several frames."""

import re
import statistics
import threading
from collections.abc import Callable, Collection, Sequence
from dataclasses import dataclass, field, replace
from typing import Any

from watchdog_app.config import Settings
from watchdog_app.vision.capture import Image
from watchdog_app.vision.detector import PixelBox, Tracked

AGREEING_READS = 2
"""Reads of the same text needed before a plate is reported."""
SETTLED_READS = 3
"""Reads of the reported text after which a track is not read again."""
TRACK_READ_INTERVAL_S = 0.3
FRAME_SEARCH_INTERVAL_S = 1.0
MAX_CROPS_PER_FRAME = 2
"""Bounds the plate reading time added to one frame."""
TRACK_EXPIRY_S = 10.0
MAX_TEXTS = 100
"""Different texts to count for one plate; a real one gives a few."""


@dataclass(frozen=True, slots=True)
class PlateRead:
    """One plate found in an image."""

    text: str
    """Normalised to upper-case letters and digits."""
    confidence: float
    """Mean confidence of the characters."""
    box: PixelBox
    detector_confidence: float


PlateFinder = Callable[[Image], list[PlateRead]]


def normalise(text: str) -> str:
    """Keep only letters and digits, in upper case."""
    return re.sub(r"[^A-Z0-9]", "", text.upper())


class PlateEngine:
    """fast-alpr, loaded once and shared by every camera.

    It needs no lock: its detector and OCR only read their own attributes
    and call `onnxruntime.InferenceSession.run`, which is thread-safe.
    """

    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._alpr: Any = None
        self._loading = threading.Lock()

    def load(self) -> None:
        """Load the models unless already loaded."""
        with self._loading:
            if self._alpr is None:
                from fast_alpr import ALPR  # noqa: PLC0415 - optional, heavy

                # On the CPU, so plate reading does not compete with YOLO for
                # GPU memory.
                self._alpr = ALPR(
                    detector_model=self._settings.plate_detector,
                    detector_providers=["CPUExecutionProvider"],
                    ocr_model=self._settings.plate_ocr,
                    ocr_device="cpu",
                )

    def find(self, image: Image) -> list[PlateRead]:
        """Return every plate with readable text in a BGR image."""
        self.load()
        reads = []
        for result in self._alpr.predict(image):
            text = normalise(result.ocr.text) if result.ocr else ""
            if text:
                box = result.detection.bounding_box
                reads.append(
                    PlateRead(
                        text=text,
                        confidence=_mean(result.ocr.confidence),
                        box=(box.x1, box.y1, box.x2, box.y2),
                        detector_confidence=result.detection.confidence,
                    )
                )
        return reads


def _mean(confidence: float | list[float]) -> float:
    """Average the per-character confidence that newer OCR models give."""
    if isinstance(confidence, list):
        return statistics.fmean(confidence) if confidence else 0.0
    return confidence


class PlateVotes:
    """Texts read for one plate, weighted by confidence."""

    def __init__(self) -> None:
        self._weights: dict[str, float] = {}
        self._reads: dict[str, int] = {}

    def add(self, text: str, confidence: float) -> None:
        """Count one read, and forget the text unread for longest."""
        # Taking a text out first puts it behind all others.
        self._weights[text] = self._weights.pop(text, 0.0) + confidence
        self._reads[text] = self._reads.pop(text, 0) + 1
        if len(self._reads) > MAX_TEXTS:
            oldest = next(iter(self._reads))
            del self._weights[oldest], self._reads[oldest]

    def reads(self, text: str) -> int:
        """Return how often `text` was read."""
        return self._reads.get(text, 0)

    @property
    def plate(self) -> str | None:
        """Return the heaviest text read at least twice."""
        agreed = [
            text
            for text, reads in self._reads.items()
            if reads >= AGREEING_READS
        ]
        return max(agreed, key=self._weights.__getitem__, default=None)

    @property
    def settled(self) -> bool:
        """Tell whether further reads are unlikely to change the plate."""
        plate = self.plate
        return plate is not None and self.reads(plate) >= SETTLED_READS


@dataclass(frozen=True, slots=True)
class TrackPlate:
    """The plate of a tracked vehicle in one frame."""

    text: str | None
    box: PixelBox | None
    """Set when the plate was located in this frame."""


@dataclass(frozen=True, slots=True)
class PlateFindings:
    """Plates in one frame."""

    tracks: dict[int, TrackPlate]
    standalone: list[PlateRead]
    """Plates found without a vehicle, once their text is agreed."""


@dataclass(slots=True)
class _TrackState:
    last_seen: float
    next_read: float = 0.0
    votes: PlateVotes = field(default_factory=PlateVotes)

    def is_due(self, now: float) -> bool:
        return not self.votes.settled and self.next_read <= now


class PlateReader:
    """Reads the plates of one camera's tracked vehicles."""

    def __init__(self, find: PlateFinder, vehicle_labels: Collection[str]):
        self._find = find
        self._vehicle_labels = vehicle_labels
        self._tracks: dict[int, _TrackState] = {}
        self._next_search = 0.0
        self._frame_votes = PlateVotes()

    def read(
        self, frame: Image, objects: Sequence[Tracked], now: float
    ) -> PlateFindings:
        """Read plates in a frame; `now` is a monotonic time in seconds."""
        vehicles = [o for o in objects if o.label in self._vehicle_labels]
        for vehicle in vehicles:
            state = self._tracks.setdefault(vehicle.track_id, _TrackState(now))
            state.last_seen = now
        self._tracks = {
            track_id: state
            for track_id, state in self._tracks.items()
            if now - state.last_seen <= TRACK_EXPIRY_S
        }
        if not vehicles:
            return PlateFindings({}, self._search_frame(frame, now))
        located = self._read_due(frame, vehicles, now)
        plates = {
            vehicle.track_id: TrackPlate(
                self._tracks[vehicle.track_id].votes.plate,
                located.get(vehicle.track_id),
            )
            for vehicle in vehicles
        }
        return PlateFindings(plates, [])

    def _read_due(
        self, frame: Image, vehicles: list[Tracked], now: float
    ) -> dict[int, PixelBox]:
        """Read the vehicles waiting longest; return where plates were."""
        tracks = [(self._tracks[v.track_id], v) for v in vehicles]
        due = sorted(
            ((state, v) for state, v in tracks if state.is_due(now)),
            key=lambda track: track[0].next_read,
        )
        located = {}
        for state, vehicle in due[:MAX_CROPS_PER_FRAME]:
            state.next_read = now + TRACK_READ_INTERVAL_S
            read = self._read_vehicle(frame, vehicle.box)
            if read:
                state.votes.add(read.text, read.confidence)
                located[vehicle.track_id] = read.box
        return located

    def _read_vehicle(self, frame: Image, box: PixelBox) -> PlateRead | None:
        """Read the clearest plate inside a box, in frame coordinates."""
        height, width = frame.shape[:2]
        left, top = max(int(box[0]), 0), max(int(box[1]), 0)
        right, bottom = min(int(box[2]), width), min(int(box[3]), height)
        if right <= left or bottom <= top:
            return None
        reads = self._find(frame[top:bottom, left:right])
        if not reads:
            return None
        best = max(reads, key=lambda read: read.detector_confidence)
        x1, y1, x2, y2 = best.box
        return replace(best, box=(x1 + left, y1 + top, x2 + left, y2 + top))

    def _search_frame(self, frame: Image, now: float) -> list[PlateRead]:
        """Search the whole frame now and then, for close-up cameras."""
        if now < self._next_search:
            return []
        self._next_search = now + FRAME_SEARCH_INTERVAL_S
        reads = self._find(frame)
        if not reads:
            # The plates seen before have left; do not let them vote later.
            self._frame_votes = PlateVotes()
            return []
        for read in reads:
            self._frame_votes.add(read.text, read.confidence)
        return [
            read
            for read in reads
            if self._frame_votes.reads(read.text) >= AGREEING_READS
        ]
