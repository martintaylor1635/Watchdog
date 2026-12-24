import {
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type RefObject,
} from 'react';
import { fitContain } from '../overlay';
import {
  DOUBLE_TAP_SCALE,
  limitZoom,
  panBy,
  UNZOOMED,
  zoomAt,
  type Point,
  type Zoom,
  type ZoomLayout,
} from './zoom';

/** Fingers wobble; a press that moves less than this is still a tap. */
const TAP_SLOP = 10;
const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_DISTANCE = 40;
const SWIPE_DISTANCE = 50;
const WHEEL_ZOOM_SPEED = 0.01;
/** One notch of a mouse wheel counts for much more than a trackpad event. */
const MAX_WHEEL_DELTA = 25;

interface PictureGestures {
  stageRef: RefObject<HTMLElement | null>;
  aspectRatio: number;
  /** The zoom starts afresh when the camera changes. */
  cameraId: string;
  /** Zoom with the wheel alone, where there is no page to scroll. */
  wheelZooms: boolean;
  onTap: () => void;
  onSwipe: (direction: 'left' | 'right') => void;
}

interface Press {
  start: Point;
  /** More than one finger at some time, so neither a tap nor a swipe. */
  pinched: boolean;
  startedZoomed: boolean;
}

interface ZoomState {
  cameraId: string;
  zoom: Zoom;
  /** Glide to the new zoom, unless it follows a finger. */
  glides: boolean;
}

/**
 * Pinch, drag, double tap and wheel zoom the picture; a swipe over the whole
 * picture and a single tap are reported.
 */
export function usePictureGestures({
  stageRef,
  aspectRatio,
  cameraId,
  wheelZooms,
  onTap,
  onSwipe,
}: PictureGestures) {
  const [state, setState] = useState<ZoomState>({
    cameraId,
    zoom: UNZOOMED,
    glides: false,
  });
  if (state.cameraId !== cameraId) {
    setState({ cameraId, zoom: UNZOOMED, glides: false });
  }
  const { zoom, glides } = state;
  const zoomed = zoom.scale > UNZOOMED.scale;

  const fingers = useRef(new Map<number, Point>());
  const press = useRef<Press | null>(null);
  const lastTap = useRef<(Point & { time: number }) | null>(null);
  const tapTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const observer = new ResizeObserver(() => {
      setState((current) => ({
        ...current,
        zoom: limitZoom(current.zoom, layoutOf(stage, aspectRatio)),
      }));
    });
    observer.observe(stage);
    return () => {
      observer.disconnect();
    };
  }, [stageRef, aspectRatio]);

  // React listens passively to these events, which cannot prevent anything.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !wheelZooms) return;
      event.preventDefault();
      const delta = Math.max(
        -MAX_WHEEL_DELTA,
        Math.min(event.deltaY, MAX_WHEEL_DELTA),
      );
      const factor = Math.exp(-delta * WHEEL_ZOOM_SPEED);
      const layout = layoutOf(stage, aspectRatio);
      const point = fromMiddle(stage, pointOf(event));
      setState((current) => ({
        ...current,
        zoom: zoomAt(current.zoom, layout, point, current.zoom.scale * factor),
        glides: false,
      }));
    };
    // One finger scrolls the page, unless it drags the zoomed picture. If the
    // browser took that for a scroll, it would ignore taps on buttons until its
    // momentum has run out.
    const onTouchMove = (event: TouchEvent) => {
      const ours = zoomed || event.touches.length > 1;
      if (ours && event.cancelable) event.preventDefault();
    };
    stage.addEventListener('wheel', onWheel, { passive: false });
    stage.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => {
      stage.removeEventListener('wheel', onWheel);
      stage.removeEventListener('touchmove', onTouchMove);
    };
  }, [stageRef, aspectRatio, wheelZooms, zoomed]);

  useEffect(
    () => () => {
      window.clearTimeout(tapTimer.current);
    },
    [],
  );

  const changeZoom = (
    change: (zoom: Zoom, layout: ZoomLayout, stage: HTMLElement) => Zoom,
    glides = false,
  ) => {
    const stage = stageRef.current;
    if (!stage) return;
    const layout = layoutOf(stage, aspectRatio);
    setState((current) => ({
      ...current,
      zoom: change(current.zoom, layout, stage),
      glides,
    }));
  };

  const drag = (from: Point, to: Point) => {
    changeZoom((current, layout) => panBy(current, layout, between(from, to)));
  };

  /** One finger moved while the other stayed where it is. */
  const pinch = (still: Point, from: Point, to: Point) => {
    const factor = distance(still, to) / Math.max(distance(still, from), 1);
    const middle = middleOf(still, to);
    const moved = between(middleOf(still, from), middle);
    changeZoom((current, layout, stage) =>
      zoomAt(
        panBy(current, layout, moved),
        layout,
        fromMiddle(stage, middle),
        current.scale * factor,
      ),
    );
  };

  const tap = (point: Point) => {
    const previous = lastTap.current;
    const time = performance.now();
    window.clearTimeout(tapTimer.current);
    if (
      previous &&
      time - previous.time < DOUBLE_TAP_MS &&
      distance(point, previous) < DOUBLE_TAP_DISTANCE
    ) {
      lastTap.current = null;
      changeZoom(
        (current, layout, stage) =>
          current.scale > UNZOOMED.scale
            ? UNZOOMED
            : zoomAt(
                current,
                layout,
                fromMiddle(stage, point),
                DOUBLE_TAP_SCALE,
              ),
        true,
      );
      return;
    }
    lastTap.current = { ...point, time };
    // Wait for a second tap, so that a double tap does not count as one too.
    tapTimer.current = window.setTimeout(onTap, DOUBLE_TAP_MS);
  };

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = pointOf(event);
    fingers.current.set(event.pointerId, point);
    if (press.current) press.current.pinched = true;
    else {
      press.current = { start: point, pinched: false, startedZoomed: zoomed };
    }
  };

  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const from = fingers.current.get(event.pointerId);
    if (!from) return;
    const to = pointOf(event);
    const other = [...fingers.current].find(([id]) => id !== event.pointerId);
    fingers.current.set(event.pointerId, to);
    if (other) pinch(other[1], from, to);
    else if (zoomed) drag(from, to);
  };

  const onPointerUp = (event: PointerEvent<HTMLElement>) => {
    if (!fingers.current.delete(event.pointerId)) return;
    const finished = press.current;
    if (fingers.current.size > 0 || !finished) return;
    press.current = null;
    if (finished.pinched) return;
    const end = pointOf(event);
    const moved = between(finished.start, end);
    if (Math.hypot(moved.x, moved.y) < TAP_SLOP) tap(end);
    else if (
      event.pointerType !== 'mouse' &&
      !finished.startedZoomed &&
      isSwipe(moved)
    ) {
      onSwipe(moved.x < 0 ? 'left' : 'right');
    }
  };

  // The browser took the finger over, for example to scroll the page.
  const onPointerCancel = (event: PointerEvent<HTMLElement>) => {
    fingers.current.delete(event.pointerId);
    if (fingers.current.size === 0) press.current = null;
  };

  return {
    zoom,
    zoomed,
    glides,
    resetZoom: () => {
      setState({ cameraId, zoom: UNZOOMED, glides: true });
    },
    /** For the element that lies over the whole stage. */
    handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel },
  };
}

function layoutOf(stage: HTMLElement, aspectRatio: number): ZoomLayout {
  const { clientWidth: width, clientHeight: height } = stage;
  return {
    stage: { width, height },
    picture: fitContain(aspectRatio, 1, width, height),
  };
}

function isSwipe(moved: Point): boolean {
  const across = Math.abs(moved.x);
  return across > SWIPE_DISTANCE && across > 2 * Math.abs(moved.y);
}

function pointOf(event: { clientX: number; clientY: number }): Point {
  return { x: event.clientX, y: event.clientY };
}

function fromMiddle(stage: HTMLElement, point: Point): Point {
  const { left, top, width, height } = stage.getBoundingClientRect();
  return { x: point.x - left - width / 2, y: point.y - top - height / 2 };
}

function between(from: Point, to: Point): Point {
  return { x: to.x - from.x, y: to.y - from.y };
}

function middleOf(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
