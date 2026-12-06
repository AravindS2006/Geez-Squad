'use client';
/**
 * Spoken guidance for the body scan. Once the phone is propped up 2–3 m away the screen is
 * too small to read, so every instruction that matters is also said out loud: the test and
 * how to stand, what to fix in the framing, the 3-2-1, reps and seconds, and the result.
 *
 * Uses the browser's own speech synthesis (on-device, nothing is sent anywhere). It is on by
 * default and the choice is remembered on this device. Browsers without speech simply skip it.
 * `unlock()` must run inside the tap that starts the scan: iOS only allows speech that a user
 * gesture started first.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

const STORE = 'geez-body-scan-voice';
type Say = { interrupt?: boolean };

const synth = () =>
  typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;

function pickVoice(s: SpeechSynthesis) {
  const voices = s.getVoices();
  return (
    voices.find((v) => v.lang === 'en-IN') ??
    voices.find((v) => v.lang.startsWith('en') && v.localService) ??
    voices.find((v) => v.lang.startsWith('en')) ??
    null
  );
}

export function useVoiceGuide() {
  const [on, setOn] = useState(() => {
    try {
      return localStorage.getItem(STORE) !== 'off';
    } catch {
      return true;
    }
  });
  const onRef = useRef(on);
  const speakingUntil = useRef(0);

  const say = useCallback((text: string, { interrupt = false }: Say = {}) => {
    const s = synth();
    if (!s || !onRef.current || !text) return;
    if (interrupt) s.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const voice = pickVoice(s);
    if (voice) u.voice = voice;
    u.lang = voice?.lang ?? 'en-IN';
    u.rate = 1;
    // Some browsers never fire `end`; estimate the length so `busy()` cannot stick forever.
    const estimate = 600 + text.length * 65;
    speakingUntil.current = Math.max(speakingUntil.current, performance.now()) + estimate;
    u.onend = u.onerror = () => {
      if (!s.speaking && !s.pending) speakingUntil.current = 0;
    };
    s.speak(u);
  }, []);

  /** True while an instruction is still being read out. */
  const busy = useCallback(() => {
    const s = synth();
    if (!s || !onRef.current) return false;
    return (s.speaking || s.pending) && performance.now() < speakingUntil.current;
  }, []);

  const stop = useCallback(() => {
    synth()?.cancel();
    speakingUntil.current = 0;
  }, []);

  /** Call from the tap that starts the scan. */
  const unlock = useCallback(() => {
    const s = synth();
    if (!s || !onRef.current) return;
    s.cancel();
    s.speak(new SpeechSynthesisUtterance(''));
  }, []);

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
      synth()?.cancel();
      const u = new SpeechSynthesisUtterance('Voice guide on');
      synth()?.speak(u);
    } else stop();
  }, [stop]);

  useEffect(() => stop, [stop]);

  return { supported: synth() !== null, on, say, busy, stop, unlock, toggle };
}
