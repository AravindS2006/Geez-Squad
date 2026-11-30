'use client';
/**
 * Live session coach kit: one-tap cues and an interval timer. Both send through the caller's
 * existing cue function (persisted private or class cues); nothing here touches the camera,
 * tracks or LiveKit.
 */
import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Timer } from 'lucide-react';
import {
  INTERVAL_PRESETS,
  QUICK_CUES,
  formatSeconds,
  intervalState,
  phaseCue,
  type IntervalState,
} from '@/lib/live-coaching';
import s from './live-coach-kit.module.css';

export function QuickCues({
  onSend,
  disabled,
  targetName,
}: {
  onSend: (text: string) => Promise<unknown>;
  disabled: boolean;
  targetName?: string | null;
}) {
  const [sent, setSent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className={s.quick}>
      <span className={s.title}>
        One-tap cue{targetName ? ` to ${targetName.split(' ')[0]}` : ' to everyone'}
      </span>
      <div className={s.chips}>
        {QUICK_CUES.map((cue) => (
          <button
            key={cue.id}
            type="button"
            className={s.chip}
            data-group={cue.group}
            data-sent={sent === cue.id || undefined}
            title={cue.text}
            aria-label={`Send: ${cue.text}`}
            disabled={disabled || busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onSend(cue.text);
                setSent(cue.id);
                window.setTimeout(
                  () => setSent((value) => (value === cue.id ? null : value)),
                  1500,
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            {cue.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function IntervalTimer({
  live,
  onAnnounce,
}: {
  live: boolean;
  onAnnounce: (text: string) => Promise<unknown>;
}) {
  const [presetId, setPresetId] = useState(INTERVAL_PRESETS[0].id);
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);
  const [announce, setAnnounce] = useState(true);
  const preset = INTERVAL_PRESETS.find((value) => value.id === presetId)!;
  const state = intervalState(preset, elapsed);
  const startedAt = useRef(0);
  const lastKey = useRef('');
  // Latest props for the timer callback, without restarting the interval.
  const latest = useRef({ live, announce, onAnnounce });
  useEffect(() => {
    latest.current = { live, announce, onAnnounce };
  }, [live, announce, onAnnounce]);
  const cue = (value: IntervalState) => {
    navigator.vibrate?.(value.phase === 'work' ? [120] : [60, 60, 60]);
    if (latest.current.announce && latest.current.live)
      void latest.current.onAnnounce(phaseCue(preset, value));
  };
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => {
      const next = Math.floor((performance.now() - startedAt.current) / 1000);
      const value = intervalState(preset, next);
      const key = `${value.phase}:${value.round}`;
      setElapsed(next);
      if (key !== lastKey.current) {
        lastKey.current = key;
        navigator.vibrate?.(value.phase === 'work' ? [120] : [60, 60, 60]);
        if (latest.current.announce && latest.current.live)
          void latest.current.onAnnounce(phaseCue(preset, value));
      }
      if (value.phase === 'done') setRunning(false);
    }, 250);
    return () => window.clearInterval(timer);
  }, [running, preset]);
  // The click's timestamp shares performance.now()'s clock, so no clock read during render.
  function toggle(event: React.MouseEvent) {
    if (running) return setRunning(false);
    const from = state.phase === 'done' ? 0 : elapsed;
    startedAt.current = event.timeStamp - from * 1000;
    if (from === 0) {
      setElapsed(0);
      lastKey.current = 'work:1';
      cue(intervalState(preset, 0));
    }
    setRunning(true);
  }
  const share = state.total ? Math.min(1, elapsed / state.total) : 0;
  return (
    <section className={s.timer} aria-label="Interval timer" data-phase={state.phase}>
      <header>
        <span className={s.title}>
          <Timer size={14} aria-hidden="true" /> Interval timer
        </span>
        <select
          aria-label="Interval format"
          value={presetId}
          disabled={running}
          onChange={(event) => {
            setPresetId(event.target.value);
            setElapsed(0);
          }}
        >
          {INTERVAL_PRESETS.map((value) => (
            <option key={value.id} value={value.id}>
              {value.label}
            </option>
          ))}
        </select>
      </header>
      <div className={s.face} role="timer" aria-live="off">
        <b>
          {elapsed === 0 && !running
            ? formatSeconds(preset.workSeconds)
            : formatSeconds(state.remaining)}
        </b>
        <span>
          {state.phase === 'done'
            ? 'Done'
            : elapsed === 0 && !running
              ? 'Ready'
              : `${state.phase === 'work' ? 'Work' : 'Rest'} · round ${state.round}/${preset.rounds}`}
        </span>
      </div>
      <div className={s.bar} aria-hidden="true">
        <i style={{ width: `${share * 100}%` }} />
      </div>
      <div className={s.controls}>
        <button type="button" className="button outline" onClick={toggle}>
          {running ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
          {running ? 'Pause' : elapsed ? 'Resume' : 'Start'}
        </button>
        <button
          type="button"
          className="button outline"
          aria-label="Reset timer"
          disabled={!elapsed}
          onClick={() => {
            setRunning(false);
            setElapsed(0);
          }}
        >
          <RotateCcw size={16} aria-hidden="true" />
        </button>
        <label className={s.toggle}>
          <input
            type="checkbox"
            checked={announce}
            onChange={(event) => setAnnounce(event.target.checked)}
          />
          Announce Work/Rest in the session
        </label>
      </div>
    </section>
  );
}
