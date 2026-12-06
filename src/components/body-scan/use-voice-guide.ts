'use client';
/**
 * The body scan's voice coach (the words come from `@/lib/scan-coach`). Once the phone is
 * propped up 2–3 m away the screen is too small to read, so the guidance is spoken, with soft
 * beeps for the countdown and a chime when a test is saved. Beeps use Web Audio, so there is
 * still a cue on phones that have no text-to-speech voice.
 *
 * Speech is the browser's own (on-device, nothing is sent anywhere). Browser quirks handled:
 * - Speech must start inside the tap that starts the scan (iOS): `prime()` is called there and
 *   speaks the first real line; an empty "unlock" utterance can stall Chrome's queue.
 * - Chrome drops an utterance spoken straight after `cancel()`: interrupting lines wait a beat.
 * - Chrome can garbage-collect a playing utterance (then nothing fires): the current one is kept.
 * - Voices load late: the voice is picked again once `voiceschanged` fires.
 * - If nothing starts speaking within a few seconds, `status` becomes 'unavailable' so the page
 *   can say so instead of staying silent.
 * On by default; the choice is remembered on this device.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

const STORE = 'geez-body-scan-voice';
type Say = { interrupt?: boolean };
export type VoiceStatus = 'unknown' | 'ok' | 'unavailable';

const synth = () =>
  typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;

function pickVoice(s: SpeechSynthesis) {
  const voices = s.getVoices().filter((v) => v.lang.toLowerCase().startsWith('en'));
  const score = (v: SpeechSynthesisVoice) =>
    (v.lang === 'en-IN' ? 4 : v.lang === 'en-GB' ? 2 : v.lang === 'en-US' ? 1 : 0) +
    (/natural|neural|google|siri|enhanced|premium/i.test(v.name) ? 3 : 0) +
    (v.localService ? 1 : 0);
  return voices.sort((a, b) => score(b) - score(a))[0] ?? null;
}

type Tone = 'tick' | 'go' | 'done';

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
  const voice = useRef<SpeechSynthesisVoice | null>(null);
  const current = useRef<SpeechSynthesisUtterance | null>(null);
  const speakingUntil = useRef(0);
  const pendingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startCheck = useRef<ReturnType<typeof setTimeout> | null>(null);
  const audio = useRef<AudioContext | null>(null);

  useEffect(() => {
    const s = synth();
    if (!s) return;
    const load = () => {
      voice.current = pickVoice(s);
    };
    load();
    s.addEventListener?.('voiceschanged', load);
    return () => s.removeEventListener?.('voiceschanged', load);
  }, []);

  const speakNow = useCallback((text: string) => {
    const s = synth();
    if (!s) return;
    const u = new SpeechSynthesisUtterance(text);
    voice.current ??= pickVoice(s);
    if (voice.current) u.voice = voice.current;
    u.lang = voice.current?.lang ?? 'en-IN';
    u.rate = 0.98;
    u.pitch = 1;
    // Some browsers never fire `end`; an estimate keeps `busy()` from sticking.
    speakingUntil.current =
      Math.max(speakingUntil.current, performance.now()) + 700 + text.length * 70;
    u.onstart = () => {
      if (startCheck.current) clearTimeout(startCheck.current);
      setStatus('ok');
    };
    u.onend = () => {
      if (current.current === u) current.current = null;
      if (!s.speaking && !s.pending) speakingUntil.current = 0;
    };
    u.onerror = (event) => {
      if (current.current === u) current.current = null;
      if (event.error === 'not-allowed' || event.error === 'synthesis-unavailable')
        setStatus('unavailable');
    };
    current.current = u;
    // Chrome can leave the engine paused (after a tab switch); resume is harmless otherwise.
    s.resume();
    s.speak(u);
    if (!startCheck.current)
      startCheck.current = setTimeout(() => {
        setStatus((value) => (value === 'ok' ? value : 'unavailable'));
      }, 4000);
  }, []);

  const say = useCallback(
    (text: string, { interrupt = false }: Say = {}) => {
      const s = synth();
      if (!s || !onRef.current || !text) return;
      if (pendingTimer.current) clearTimeout(pendingTimer.current);
      pendingTimer.current = null;
      if (interrupt && (s.speaking || s.pending)) {
        s.cancel();
        speakingUntil.current = 0;
        // Chrome (Android especially) drops a line spoken in the same tick as cancel().
        pendingTimer.current = setTimeout(() => speakNow(text), 90);
        return;
      }
      speakNow(text);
    },
    [speakNow],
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

  /** True while a line is still being read out. */
  const busy = useCallback(() => {
    const s = synth();
    if (!s || !onRef.current) return false;
    if (pendingTimer.current) return true;
    return (s.speaking || s.pending) && performance.now() < speakingUntil.current;
  }, []);

  const stop = useCallback(() => {
    if (pendingTimer.current) clearTimeout(pendingTimer.current);
    pendingTimer.current = null;
    synth()?.cancel();
    current.current = null;
    speakingUntil.current = 0;
  }, []);

  /**
   * Call from the tap that starts the scan, with the first line to say. Speaking a real line
   * inside the gesture unlocks speech on iOS; the audio context for beeps is created there too.
   */
  const prime = useCallback(
    (firstLine: string) => {
      if (!onRef.current) return;
      try {
        const Ctx =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        audio.current ??= Ctx ? new Ctx() : null;
        void audio.current?.resume();
      } catch {
        audio.current = null;
      }
      const s = synth();
      if (!s) return;
      s.cancel();
      speakNow(firstLine);
    },
    [speakNow],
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
      // This tap is a user gesture too, so it can (re)unlock speech and sound.
      setStatus('unknown');
      if (startCheck.current) clearTimeout(startCheck.current);
      startCheck.current = null;
      prime('Voice coach on.');
    } else stop();
  }, [prime, stop]);

  useEffect(
    () => () => {
      stop();
      if (startCheck.current) clearTimeout(startCheck.current);
      void audio.current?.close().catch(() => undefined);
    },
    [stop],
  );

  return { supported: synth() !== null, on, status, say, beep, busy, stop, prime, toggle };
}
