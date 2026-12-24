import { useEffect, useRef, useState } from 'react';
import type { CameraStatus, Detection, FrameHeader } from '../api/types';
import { LatestFrameDecoder } from './LatestFrameDecoder';
import { SceneRenderer } from './SceneRenderer';
import { keepSocketOpen } from './socket';

/** What the page shows about a stream, refreshed a few times a second. */
export interface StreamView {
  hasPicture: boolean;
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
  return status.state === 'online' && view.stalledSeconds === null;
}

const REFRESH_MS = 500;
const MIN_STALL_SECONDS = 3;
const MISSED_FRAMES_BEFORE_STALL = 3;

const initialView: StreamView = {
  hasPicture: false,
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
 */
export function useFrameStream(cameraId: string, showOverlays: boolean) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<SceneRenderer | null>(null);
  const [view, setView] = useState<StreamView>(initialView);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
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
      onGone: () => {
        gone = true;
      },
    });
    const refresh = window.setInterval(() => {
      const next = summarize(lastFrame, gone);
      setView((previous) => (sameView(previous, next) ? previous : next));
    }, REFRESH_MS);
    return () => {
      window.clearInterval(refresh);
      stopSocket();
      decoder.dispose();
      renderer.dispose();
      rendererRef.current = null;
      setView(initialView);
    };
  }, [cameraId]);

  useEffect(() => {
    rendererRef.current?.setOverlays(showOverlays);
  }, [showOverlays, cameraId]);

  return { canvasRef, view };
}

function summarize(lastFrame: LastFrame | null, gone: boolean): StreamView {
  if (!lastFrame) return { ...initialView, gone };
  const { header, receivedAt } = lastFrame;
  const silentSeconds = (performance.now() - receivedAt) / 1000;
  const stallAfter = Math.max(
    MIN_STALL_SECONDS,
    MISSED_FRAMES_BEFORE_STALL / Math.max(header.fps, 0.01),
  );
  return {
    hasPicture: true,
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
    a.stalledSeconds === b.stalledSeconds &&
    a.fps === b.fps &&
    a.inferenceMs === b.inferenceMs &&
    a.gone === b.gone &&
    JSON.stringify(a.detections) === JSON.stringify(b.detections)
  );
}
