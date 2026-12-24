"""Decides which detections turn into events."""

import re
from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from fnmatch import translate

from watchdog_app.domain import AlertRule, AnalysedFrame, Detection

TRACK_MEMORY = timedelta(seconds=60)
"""How long a vanished track is remembered.

Trackers drop a lost object after a few seconds, so a track unseen for this
long will not come back with the same ID.
"""
PRUNE_INTERVAL = timedelta(seconds=30)


def normalize_plate(text: str) -> str:
    """Return a plate or glob in the form plates are compared in."""
    return text.upper().replace(" ", "").replace("-", "")


@dataclass(frozen=True, slots=True)
class Match:
    """A detection that fired a rule."""

    rule: AlertRule
    detection: Detection


@dataclass(slots=True)
class _Track:
    last_seen: datetime
    fired_rule_ids: set[str] = field(default_factory=set)


CooldownKey = tuple[str, str, str, str | None]


class _CompiledRule:
    """A rule prepared so that matching a detection is cheap."""

    __slots__ = ("camera_ids", "labels", "plate_patterns", "rule")

    def __init__(self, rule: AlertRule) -> None:
        self.rule = rule
        self.camera_ids = frozenset(rule.camera_ids)
        self.labels = frozenset(rule.labels)
        self.plate_patterns = tuple(
            re.compile(translate(normalize_plate(glob)))
            for glob in rule.plates
        )

    def matches(self, camera_id: str, detection: Detection) -> bool:
        return (
            self.rule.enabled
            and (not self.camera_ids or camera_id in self.camera_ids)
            and (not self.labels or detection.label in self.labels)
            and detection.confidence >= self.rule.min_confidence
            and self._plate_matches(detection.plate)
        )

    def _plate_matches(self, plate: str | None) -> bool:
        if not self.plate_patterns:
            return True
        if not plate:
            return False
        normalized = normalize_plate(plate)
        return any(p.match(normalized) for p in self.plate_patterns)


class AlertEngine:
    """Applies alert rules to analysed frames, using their capture times.

    A rule fires at most once per tracked object and at most once per
    cooldown for the same rule, camera, label and plate.
    """

    def __init__(self, rules: Iterable[AlertRule] = ()) -> None:
        self._rules: tuple[_CompiledRule, ...] = ()
        self._rules_by_id: dict[str, AlertRule] = {}
        self._last_fired: dict[CooldownKey, datetime] = {}
        self._tracks: dict[tuple[str, int], _Track] = {}
        self._next_prune: datetime | None = None
        self.set_rules(rules)

    def set_rules(self, rules: Iterable[AlertRule]) -> None:
        """Replace the rules; the next frame uses the new ones."""
        self._rules = tuple(_CompiledRule(rule) for rule in rules)
        self._rules_by_id = {c.rule.id: c.rule for c in self._rules}

    def evaluate(self, frame: AnalysedFrame) -> list[Match]:
        """Return the detections in the frame that fire a rule."""
        now = frame.captured_at
        self._prune_if_due(now)
        matches = []
        for detection in frame.detections:
            track = self._seen_track(frame.camera_id, detection, now)
            for compiled in self._rules:
                if not compiled.matches(frame.camera_id, detection):
                    continue
                rule = compiled.rule
                key = (
                    rule.id,
                    frame.camera_id,
                    detection.label,
                    detection.plate,
                )
                if self._may_fire(rule, key, track, now):
                    self._last_fired[key] = now
                    track.fired_rule_ids.add(rule.id)
                    matches.append(Match(rule, detection))
        return matches

    def _seen_track(
        self, camera_id: str, detection: Detection, now: datetime
    ) -> _Track:
        """Return the detection's track; an untracked one gets its own."""
        if detection.track_id is None:
            return _Track(now)
        key = (camera_id, detection.track_id)
        track = self._tracks.setdefault(key, _Track(now))
        track.last_seen = now
        return track

    def _may_fire(
        self, rule: AlertRule, key: CooldownKey, track: _Track, now: datetime
    ) -> bool:
        if rule.id in track.fired_rule_ids:
            return False
        last = self._last_fired.get(key)
        return last is None or not self._cooling_down(rule, last, now)

    @staticmethod
    def _cooling_down(rule: AlertRule, last: datetime, now: datetime) -> bool:
        # A clock that went backwards ends the cooldown rather than
        # silencing the rule until it catches up.
        cooldown = timedelta(seconds=rule.cooldown_seconds)
        return last <= now < last + cooldown

    def _prune_if_due(self, now: datetime) -> None:
        if self._next_prune is not None and now < self._next_prune:
            return
        self._next_prune = now + PRUNE_INTERVAL
        forget_before = now - TRACK_MEMORY
        self._tracks = {
            key: track
            for key, track in self._tracks.items()
            if track.last_seen >= forget_before
        }
        self._last_fired = {
            key: last
            for key, last in self._last_fired.items()
            if key[0] in self._rules_by_id
            and self._cooling_down(self._rules_by_id[key[0]], last, now)
        }
