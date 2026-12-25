import { useEffect, useRef, useState } from 'react';
import type { CameraStatus, Detection, FrameHeader } from '../api/types';
import { LatestFrameDecoder } from './LatestFrameDecoder';
import { SceneRenderer } from './SceneRenderer';
import { keepSocketOpen } from './socket';

/** What the page shows about a stream, refreshed a few times a second. */
export interface StreamView {
  hasPicture: boolean;
  /** Width divided by height, known once a frame has arrived. */
  aspectRatio: number | null;
  /** Whole seconds since the last frame once frames stop arriving. */
  stalledSeconds: number | null;
  fps: number | null;
  inferenceMs: number | null;
  detections: readonly Detection[];
  /** The server closed the stream because the camera no longer exists. */
  gone: boolean;
}

/** Whether the figures and detections in the view are current. */
export function isLive(status: CameraStatus, view: StreamView): boolean {
  return (
    status.state === 'online' &&
    view.hasPicture &&
    view.stalledSeconds === null &&
    !view.gone
  );
}

const REFRESH_MS = 500;
const MIN_STALL_SECONDS = 3;
const MISSED_FRAMES_BEFORE_STALL = 3;

const initialView: StreamView = {
  hasPicture: false,
  aspectRatio: null,
  stalledSeconds: null,
  fps: null,
  inferenceMs: null,
  detections: [],
  gone: false,
};

interface LastFrame {
  header: FrameHeader;
  receivedAt: number;
}

/**
 * Streams a camera into the returned canvas ref. Frames go straight to the
 * canvas; React only sees a summary, so the page does not re-render per frame.
 *
 * While paused, or while the page is hidden, nothing is received and the last
 * picture is forgotten: afterwards it is neither live nor a sign of trouble.
 */
export function useFrameStream(
  cameraId: string,
  showOverlays: boolean,
  paused = false,
) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<SceneRenderer | null>(null);
  const [view, setView] = useState<StreamView>(initialView);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || paused) return;
    const renderer = new SceneRenderer(canvas);
    rendererRef.current = renderer;
    let lastFrame: LastFrame | null = null;
    let gone = false;
    const decoder = new LatestFrameDecoder((bitmap, header) => {
      renderer.show(bitmap, header.detections);
      lastFrame = { header, receivedAt: performance.now() };
    });
    const stopSocket = keepSocketOpen({
      path: `/ws/cameras/${encodeURIComponent(cameraId)}`,
      binary: true,
      pauseWhenHidden: true,
      onMessage: (data) => {
        if (data instanceof ArrayBuffer) decoder.push(data);
      },
      onPause: () => {
        decoder.discard();
        lastFrame = null;
        setView(withoutPicture);
      },
      onGone: () => {
        gone = true;
      },
    });
    const refresh = window.setInterval(() => {
      setView((previous) => {
        const next = lastFrame
          ? summarize(lastFrame, gone)
          : { ...withoutPicture(previous), gone };
        return sameView(previous, next) ? previous : next;
      });
    }, REFRESH_MS);
    return () => {
      window.clearInterval(refresh);
      stopSocket();
      decoder.discard();
      renderer.dispose();
      rendererRef.current = null;
      setView(withoutPicture);
    };
  }, [cameraId, paused]);

  useEffect(() => {
    rendererRef.current?.setOverlays(showOverlays);
  }, [showOverlays, cameraId, paused]);

  return { canvasRef, view };
}

/** Keeps the shape, so that the page does not jump while a stream resumes. */
function withoutPicture({ aspectRatio }: StreamView): StreamView {
  return { ...initialView, aspectRatio };
}

function summarize(
  { header, receivedAt }: LastFrame,
  gone: boolean,
): StreamView {
  const silentSeconds = (performance.now() - receivedAt) / 1000;
  const stallAfter = Math.max(
    MIN_STALL_SECONDS,
    MISSED_FRAMES_BEFORE_STALL / Math.max(header.fps, 0.01),
  );
  return {
    hasPicture: true,
    aspectRatio: header.height > 0 ? header.width / header.height : null,
    stalledSeconds:
      silentSeconds > stallAfter ? Math.floor(silentSeconds) : null,
    fps: header.fps,
    inferenceMs: header.inference_ms,
    detections: header.detections,
    gone,
  };
}

function sameView(a: StreamView, b: StreamView): boolean {
  return (
    a.hasPicture === b.hasPicture &&
    a.aspectRatio === b.aspectRatio &&
    a.stalledSeconds === b.stalledSeconds &&
    a.fps === b.fps &&
    a.inferenceMs === b.inferenceMs &&
    a.gone === b.gone &&
    JSON.stringify(a.detections) === JSON.stringify(b.detections)
  );
}
