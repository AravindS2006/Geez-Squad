'use client';
/**
 * Camera + on-device pose landmarks for the Geez Body Scan.
 *
 * Follows the camera contract used by the analyzer: this hook owns the stream it requests and
 * stops it on stop/unmount (a permission grant that lands after cancel is stopped too, see
 * requestCamera); one frame is in flight at a time; every captured bitmap is closed; the
 * analysed image and its landmarks are drawn together (never landmarks over live video); a
 * timer backs up a stalled requestVideoFrameCallback. Worker first, browser task on iOS or
 * when worker graphics are missing. Frames never leave the device.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { requestCamera } from '@/lib/camera-access';
import {
  appleTouchBrowser,
  BrowserPoseTask,
  captureCanvasFrame,
  closePoseFrame,
  type PoseFrame,
} from '@/lib/pose-browser';
import type { Landmark, ScanFrame } from '@/lib/body-check';

export type CameraStatus = 'idle' | 'starting' | 'ready' | 'error';

const BONES: [number, number][] = [
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [11, 23],
  [12, 24],
  [23, 24],
  [23, 25],
  [25, 27],
  [27, 31],
  [24, 26],
  [26, 28],
  [28, 32],
];
const JOINTS = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];

function draw(
  canvas: HTMLCanvasElement,
  image: PoseFrame,
  pose: Landmark[] | undefined,
  tone: string,
) {
  const context = canvas.getContext('2d');
  if (!context) return;
  if (canvas.width !== image.width) canvas.width = image.width;
  if (canvas.height !== image.height) canvas.height = image.height;
  context.drawImage(image, 0, 0);
  if (!pose) return;
  const w = canvas.width,
    h = canvas.height;
  const seen = (i: number) => (pose[i]?.visibility ?? 0) >= 0.5;
  const line = Math.max(3, Math.round(w / 220));
  context.lineCap = 'round';
  context.strokeStyle = tone;
  context.lineWidth = line;
  context.shadowColor = tone;
  context.shadowBlur = line * 2;
  for (const [a, b] of BONES) {
    if (!seen(a) || !seen(b)) continue;
    context.beginPath();
    context.moveTo(pose[a].x * w, pose[a].y * h);
    context.lineTo(pose[b].x * w, pose[b].y * h);
    context.stroke();
  }
  context.shadowBlur = 0;
  context.fillStyle = '#ffffff';
  for (const i of JOINTS) {
    if (!seen(i)) continue;
    context.beginPath();
    context.arc(pose[i].x * w, pose[i].y * h, line * 1.3, 0, Math.PI * 2);
    context.fill();
  }
}

type Task = Worker | BrowserPoseTask;

export function usePoseCamera(onFrame: (frame: ScanFrame | null) => void, tone: string) {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<CameraStatus>('idle');
  const [error, setError] = useState('');
  const stream = useRef<MediaStream | null>(null);
  const task = useRef<Task | null>(null);
  const request = useRef<AbortController | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const frameRequest = useRef<number | null>(null);
  const inFlight = useRef(false);
  const lastMediaTime = useRef(-1);
  const generation = useRef(0);
  const frameCallback = useRef(onFrame);
  const toneRef = useRef(tone);
  useEffect(() => {
    frameCallback.current = onFrame;
    toneRef.current = tone;
  });

  const stopLoop = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    if (frameRequest.current !== null)
      video.current?.cancelVideoFrameCallback?.(frameRequest.current);
    frameRequest.current = null;
    task.current?.terminate();
    task.current = null;
    inFlight.current = false;
  }, []);

  const stop = useCallback(() => {
    generation.current += 1;
    request.current?.abort();
    request.current = null;
    stopLoop();
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
    setStatus('idle');
  }, [stopLoop]);

  const start = useCallback(async () => {
    stop();
    const run = generation.current;
    setError('');
    setStatus('starting');
    try {
      const controller = new AbortController();
      request.current = controller;
      const camera = await requestCamera(
        {
          video: {
            facingMode: 'user',
            width: { ideal: 1280 },
            height: { ideal: 720 },
            frameRate: { ideal: 30 },
          },
          audio: false,
        },
        controller.signal,
      );
      if (generation.current !== run) {
        camera.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = camera;
      const v = video.current;
      if (!v) throw new Error('The camera view is not ready. Retry.');
      v.muted = true;
      v.playsInline = true;
      v.srcObject = camera;
      await v.play();
      if (generation.current !== run) return;

      const launch = (browser: boolean) => {
        stopLoop();
        const pose: Task = browser ? new BrowserPoseTask() : new Worker('/pose-worker.js');
        const snapshot = browser ? document.createElement('canvas') : null;
        task.current = pose;
        lastMediaTime.current = -1;
        const fail = (message: string) => {
          if (generation.current !== run || task.current !== pose) return;
          stop();
          setStatus('error');
          setError(message);
        };
        pose.onerror = () => (browser ? fail('Pose tracking could not start.') : launch(true));
        pose.onmessage = ({ data }: MessageEvent) => {
          if (generation.current !== run || task.current !== pose) {
            closePoseFrame(data?.bitmap);
            return;
          }
          if (data.type === 'error') {
            closePoseFrame(data.bitmap);
            if (!browser) launch(true);
            else fail(data.message || 'Pose tracking stopped. Retry.');
            return;
          }
          if (data.type === 'ready') {
            setStatus('ready');
            const capture = async () => {
              const el = video.current;
              if (
                !el ||
                el.readyState < 2 ||
                inFlight.current ||
                document.hidden ||
                el.currentTime === lastMediaTime.current
              )
                return;
              inFlight.current = true;
              let bitmap: PoseFrame | undefined;
              try {
                lastMediaTime.current = el.currentTime;
                bitmap = snapshot ? captureCanvasFrame(el, snapshot) : await createImageBitmap(el);
                if (generation.current !== run || task.current !== pose) {
                  closePoseFrame(bitmap);
                  return;
                }
                pose.postMessage(
                  {
                    type: 'frame',
                    bitmap,
                    presentFrame: true,
                    timestamp: performance.now(),
                    mediaTimeMs: el.currentTime * 1000,
                    width: bitmap.width,
                    height: bitmap.height,
                  },
                  browser ? [] : [bitmap as ImageBitmap],
                );
              } catch {
                closePoseFrame(bitmap);
                inFlight.current = false;
              }
            };
            const el = video.current;
            if (el?.requestVideoFrameCallback) {
              const next = () => {
                if (generation.current !== run || task.current !== pose) return;
                frameRequest.current = el.requestVideoFrameCallback(next);
                void capture();
              };
              frameRequest.current = el.requestVideoFrameCallback(next);
            }
            // Backs up a stalled requestVideoFrameCallback; the media-time gate stops duplicates.
            timer.current = setInterval(() => void capture(), 50);
            return;
          }
          if (data.type === 'result') {
            inFlight.current = false;
            const landmarks = (data.poses as Landmark[][] | undefined)?.[0];
            const image = data.bitmap as PoseFrame | undefined;
            if (image && canvas.current) draw(canvas.current, image, landmarks, toneRef.current);
            closePoseFrame(image);
            frameCallback.current(
              landmarks
                ? { t: performance.now(), pose: landmarks, width: data.width, height: data.height }
                : null,
            );
          }
        };
        pose.postMessage({ type: 'init', variant: 'full', cpuOnly: false });
      };
      launch(appleTouchBrowser() || !window.Worker || !window.createImageBitmap);
    } catch (cause) {
      if (generation.current !== run) return;
      stop();
      setStatus('error');
      const name = cause instanceof DOMException ? cause.name : '';
      setError(
        name === 'NotAllowedError'
          ? 'Camera permission was blocked. Allow the camera for this site in your browser settings, then retry.'
          : name === 'NotFoundError'
            ? 'No camera was found on this device.'
            : cause instanceof Error
              ? cause.message
              : 'The camera could not start. Retry.',
      );
    }
  }, [stop, stopLoop]);

  // Release the camera and the model when the page goes away.
  useEffect(() => stop, [stop]);

  return { video, canvas, status, error, start, stop };
}
