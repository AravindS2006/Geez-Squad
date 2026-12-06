'use client';
/**
 * The body scan's voice coach (the words come from `@/lib/scan-coach`). Once the phone is
 * propped up 2–3 m away the screen is too small to read, so the guidance is spoken, with soft
 * beeps for the countdown and a chime when a test is saved.
 *
 * Every line the coach says is a pre-recorded clip in `public/coach-voice/` (made with
 * `scripts/coach-voice.mjs`), played through Web Audio. Phones' own text-to-speech is often
 * missing, muted or silent, so it is only a fallback for a line that has no clip.
 * - The audio context is created and resumed inside the tap that starts the scan (`prime()`),
 *   which is what unlocks sound on iOS and Android. The clips are then preloaded.
 * - `navigator.audioSession.type = 'playback'` (Safari) lets the coach play with the ring/silent
 *   switch on silent, like a video does.
 * - If neither a clip nor speech can play, `status` becomes 'unavailable' so the page can say so.
 * On by default; the choice is remembered on this device.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { allCoachLines, coachClipName, VOICE_ON_LINE } from '@/lib/scan-coach';

const STORE = 'geez-body-scan-voice';
const CLIP_DIR = '/coach-voice/';
type Say = { interrupt?: boolean };
export type VoiceStatus = 'unknown' | 'ok' | 'unavailable';
type Tone = 'tick' | 'go' | 'done';

const CLIPS = new Set(allCoachLines());
const synth = () =>
  typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;

export function useVoiceGuide() {
  const [on, setOn] = useState(() => {
    try {
      return localStorage.getItem(STORE) !== 'off';
    } catch {
      return true;
    }
  });
  const [status, setStatus] = useState<VoiceStatus>('unknown');
  const onRef = useRef(on);
  const audio = useRef<AudioContext | null>(null);
  const buffers = useRef(new Map<string, Promise<AudioBuffer | null>>());
  const queue = useRef<string[]>([]);
  const playing = useRef<AudioBufferSourceNode | null>(null);
  const speaking = useRef<SpeechSynthesisUtterance | null>(null);
  const busyUntil = useRef(0);
  const generation = useRef(0);
  const working = useRef(false);

  const load = useCallback((text: string) => {
    const ctx = audio.current;
    if (!ctx || !CLIPS.has(text)) return Promise.resolve(null);
    let clip = buffers.current.get(text);
    if (!clip) {
      clip = fetch(`${CLIP_DIR}${coachClipName(text)}`)
        .then((response) => (response.ok ? response.arrayBuffer() : Promise.reject()))
        .then((data) => ctx.decodeAudioData(data))
        .catch(() => {
          buffers.current.delete(text);
          return null;
        });
      buffers.current.set(text, clip);
    }
    return clip;
  }, []);

  /** Text-to-speech for a line with no clip; resolves when it ends (or seems to have). */
  const speak = useCallback((text: string) => {
    const s = synth();
    if (!s) return Promise.resolve(false);
    return new Promise<boolean>((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 0.98;
      let settled = false;
      const done = (ok: boolean) => {
        if (settled) return;
        settled = true;
        if (speaking.current === u) speaking.current = null;
        resolve(ok);
      };
      u.onstart = () => setStatus('ok');
      u.onend = () => done(true);
      u.onerror = () => done(false);
      // Some engines never fire `end`.
      setTimeout(() => done(true), 1500 + text.length * 80);
      speaking.current = u;
      s.resume();
      s.speak(u);
    });
  }, []);

  const pump = useCallback(async () => {
    if (working.current) return;
    working.current = true;
    const run = generation.current;
    try {
      while (queue.current.length && run === generation.current && onRef.current) {
        const text = queue.current.shift()!;
        const ctx = audio.current;
        if (ctx?.state === 'suspended') await ctx.resume().catch(() => undefined);
        const buffer = await load(text);
        if (run !== generation.current) break;
        if (ctx && buffer && ctx.state === 'running') {
          setStatus('ok');
          busyUntil.current = performance.now() + buffer.duration * 1000 + 250;
          await new Promise<void>((resolve) => {
            const source = ctx.createBufferSource();
            source.buffer = buffer;
            source.connect(ctx.destination);
            source.onended = () => {
              if (playing.current === source) playing.current = null;
              resolve();
            };
            playing.current = source;
            source.start();
          });
          // A short breath between sentences.
          await new Promise((resolve) => setTimeout(resolve, 180));
        } else {
          busyUntil.current = performance.now() + 1500 + text.length * 80;
          const spoke = await speak(text);
          if (!spoke && run === generation.current)
            setStatus((value) => (value === 'ok' ? value : 'unavailable'));
        }
      }
    } finally {
      working.current = false;
      if (run === generation.current) busyUntil.current = 0;
      else if (queue.current.length) void pump();
    }
  }, [load, speak]);

  const halt = useCallback(() => {
    generation.current += 1;
    queue.current = [];
    busyUntil.current = 0;
    try {
      playing.current?.stop();
    } catch {
      /* Already ended. */
    }
    playing.current = null;
    if (speaking.current) synth()?.cancel();
    speaking.current = null;
  }, []);

  /** Say one or more lines, in order. `interrupt` cuts off whatever is being said. */
  const say = useCallback(
    (lines: string | string[], { interrupt = false }: Say = {}) => {
      if (!onRef.current) return;
      const next = (Array.isArray(lines) ? lines : [lines]).filter(Boolean);
      if (!next.length) return;
      if (interrupt) halt();
      queue.current.push(...next);
      busyUntil.current = Math.max(busyUntil.current, performance.now() + 400);
      void pump();
    },
    [halt, pump],
  );

  /** A short tone: tick for 3-2-1, go when the capture starts, done when a test is saved. */
  const beep = useCallback((tone: Tone) => {
    const ctx = audio.current;
    if (!ctx || !onRef.current) return;
    const notes = tone === 'tick' ? [660] : tone === 'go' ? [880] : [660, 990];
    notes.forEach((freq, i) => {
      const at = ctx.currentTime + i * 0.12;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.18, at + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + (tone === 'go' ? 0.35 : 0.16));
      osc.connect(gain).connect(ctx.destination);
      osc.start(at);
      osc.stop(at + 0.4);
    });
  }, []);

  /** True while a line is queued or still being said. */
  const busy = useCallback(
    () => onRef.current && (queue.current.length > 0 || performance.now() < busyUntil.current),
    [],
  );

  /**
   * Call from the tap that starts the scan, with the first line to say. Creating and resuming
   * the audio context inside the gesture is what unlocks sound on phones.
   */
  const prime = useCallback(
    (firstLine?: string | string[]) => {
      if (!onRef.current) return;
      try {
        const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
        if (session) session.type = 'playback';
      } catch {
        /* Not Safari. */
      }
      try {
        const Ctx =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        audio.current ??= Ctx ? new Ctx() : null;
        void audio.current?.resume();
        const ctx = audio.current;
        if (ctx) {
          // A silent buffer played inside the gesture fully unlocks output on older iOS.
          const source = ctx.createBufferSource();
          source.buffer = ctx.createBuffer(1, 1, 22050);
          source.connect(ctx.destination);
          source.start();
        }
      } catch {
        audio.current = null;
      }
      if (firstLine) say(firstLine, { interrupt: true });
      // Warm the cache so later lines start without a fetch.
      for (const text of CLIPS) void load(text);
    },
    [load, say],
  );

  const toggle = useCallback(() => {
    const next = !onRef.current;
    onRef.current = next;
    setOn(next);
    try {
      localStorage.setItem(STORE, next ? 'on' : 'off');
    } catch {
      /* Private mode: the choice lasts for this visit. */
    }
    if (next) {
      // This tap is a user gesture too, so it can (re)unlock sound.
      setStatus('unknown');
      prime(VOICE_ON_LINE);
    } else halt();
  }, [halt, prime]);

  useEffect(
    () => () => {
      halt();
      void audio.current?.close().catch(() => undefined);
      audio.current = null;
    },
    [halt],
  );

  const supported =
    typeof window !== 'undefined' &&
    ('AudioContext' in window || 'webkitAudioContext' in window || synth() !== null);
  return { supported, on, status, say, beep, busy, stop: halt, prime, toggle };
}
