'use client';
/**
 * The Geez Body Scan: a guided, camera-only fitness check for anyone, before their first
 * session. Intro (what it measures, setup, optional height and weight) → eight guided tests
 * (position → 3-2-1 → capture → saved) → a scored report.
 *
 * The camera view, video and canvas stay mounted for the whole page (hidden with CSS while
 * not scanning), so moving between steps never remounts the media or restarts the camera.
 * All analysis is in `@/lib/body-check`; this component only routes observed frames to it.
 * Nothing is uploaded: the visitor chooses whether to send a short text summary.
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  ArrowRight,
  Camera,
  Check,
  ChevronRight,
  Lightbulb,
  Lock,
  RotateCcw,
  Ruler,
  ScanLine,
  Shirt,
  SkipForward,
  Smartphone,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  analyzeStep,
  buildReport,
  checkFraming,
  liveProgress,
  parseSnapshot,
  rating,
  SCAN_STEPS,
  snapshotOf,
  type ScanFrame,
  type ScanProfile,
  type ScanReport,
  type ScanSnapshot,
  type StepResult,
} from '@/lib/body-check';
import { usePoseCamera } from './use-pose-camera';
import { useVoiceGuide } from './use-voice-guide';
import {
  correction,
  countLine,
  freshMemory,
  goLine,
  HINT_SETTLE_MS,
  introLine,
  LOST_LINE,
  progressLine,
  readyLine,
  repLine,
  REPORT_LINE,
  RESET_LINE,
  resultLines,
  RETRY_LINE,
  WELCOME_BACK_LINE,
  type CoachMemory,
} from '@/lib/scan-coach';
import { ScanFigure } from './scan-figure';
import { ScanReportView } from './scan-report';
import f from './body-scan.module.css';

const STORE = 'geez-body-scan';
type Phase = 'intro' | 'scan' | 'report';
type StepPhase = 'position' | 'countdown' | 'capture' | 'saved';
const READY_MS = 800;
const COUNTDOWN_MS = 3000;
const LOST_MS = 3000;
/** How long the person may drift out of position before a running countdown restarts. */
const COUNTDOWN_GRACE_MS = 1200;
/** The countdown never waits longer than this for the spoken step introduction. */
const INTRO_MAX_MS = 9000;

const TONE = { idle: 'rgba(255,255,255,0.8)', ok: '#9be7a8', capture: '#e4be72' };

function rawStored() {
  try {
    return localStorage.getItem(STORE);
  } catch {
    return null;
  }
}
const subscribe = (change: () => void) => {
  window.addEventListener('storage', change);
  return () => window.removeEventListener('storage', change);
};

export function BodyScan() {
  const [phase, setPhase] = useState<Phase>('intro');
  const [index, setIndex] = useState(0);
  const [stepPhase, setStepPhase] = useState<StepPhase>('position');
  const [hint, setHint] = useState({ ok: false, text: 'Starting the camera…' });
  const [count, setCount] = useState(3);
  const [live, setLive] = useState({ readout: '', progress: 0 });
  const [results, setResults] = useState<StepResult[]>([]);
  const [lastResult, setLastResult] = useState<StepResult | null>(null);
  const [report, setReport] = useState<ScanReport | null>(null);
  const [previous, setPrevious] = useState<ScanSnapshot | null>(null);
  const [profile, setProfile] = useState<{ heightCm: string; weightKg: string }>({
    heightCm: '',
    weightKg: '',
  });
  const [tone, setTone] = useState(TONE.idle);
  const {
    supported: voiceSupported,
    on: voiceOn,
    status: voiceStatus,
    say,
    beep,
    busy: voiceBusy,
    stop: stopVoice,
    prime: primeVoice,
    toggle: toggleVoice,
  } = useVoiceGuide();
  // What the coach already said in this test, so corrections are not repeated (see scan-coach).
  const coach = useRef<CoachMemory>(freshMemory());
  const announced = useRef(new Set<string>());

  // Frame-rate state lives in refs; React state only changes when something visible does.
  const phaseRef = useRef<Phase>('intro');
  const indexRef = useRef(0);
  const stepPhaseRef = useRef<StepPhase>('position');
  const readySince = useRef<number | null>(null);
  const lostSince = useRef<number | null>(null);
  const phaseStart = useRef(0);
  const lastSeen = useRef(0);
  const captured = useRef<ScanFrame[]>([]);
  const resultsRef = useRef<StepResult[]>([]);
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // The last scan saved on this device (shown on the intro); `previous` freezes it at the
  // start of a scan so the report compares against the scan before this one.
  const storedRaw = useSyncExternalStore(subscribe, rawStored, () => null);
  const lastScan = useMemo(() => parseSnapshot(storedRaw), [storedRaw]);

  const enterStepPhase = useCallback((next: StepPhase, now = performance.now()) => {
    stepPhaseRef.current = next;
    phaseStart.current = now;
    readySince.current = null;
    lostSince.current = null;
    setStepPhase(next);
    setTone(next === 'capture' ? TONE.capture : TONE.idle);
    if (next === 'countdown') setCount(3);
    if (next === 'capture') {
      captured.current = [];
      setLive({ readout: '', progress: 0 });
    }
  }, []);

  const finishScan = useCallback((all: StepResult[]) => {
    const built = buildReport(all);
    setReport(built);
    phaseRef.current = 'report';
    setPhase('report');
    if (built.completed > 0)
      try {
        localStorage.setItem(STORE, JSON.stringify(snapshotOf(built)));
      } catch {
        /* Private mode: progress just is not remembered. */
      }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const goTo = useCallback(
    (next: number, all: StepResult[], speak = true) => {
      if (advanceTimer.current) clearTimeout(advanceTimer.current);
      advanceTimer.current = null;
      if (next >= SCAN_STEPS.length) {
        finishScan(all);
        return;
      }
      indexRef.current = next;
      setIndex(next);
      setLastResult(null);
      const step = SCAN_STEPS[next];
      setHint({ ok: false, text: step.setup });
      enterStepPhase('position');
      coach.current = { ...freshMemory(), lastSpoke: performance.now() };
      announced.current = new Set();
      if (speak) say(introLine(step.id, next, SCAN_STEPS.length));
    },
    [enterStepPhase, finishScan, say],
  );

  const record = useCallback((result: StepResult) => {
    const all = [...resultsRef.current.filter((r) => r.id !== result.id), result];
    resultsRef.current = all;
    setResults(all);
    return all;
  }, []);

  const completeStep = useCallback(() => {
    const step = SCAN_STEPS[indexRef.current];
    const result = analyzeStep(step.id, captured.current);
    captured.current = [];
    const all = record(result);
    setLastResult(result);
    enterStepPhase('saved');
    setTone(TONE.ok);
    const at = indexRef.current + 1;
    advanceTimer.current = setTimeout(() => goTo(at, all), 2200);
  }, [enterStepPhase, goTo, record]);

  const onFrame = useCallback(
    (frame: ScanFrame | null) => {
      if (phaseRef.current !== 'scan') return;
      const step = SCAN_STEPS[indexRef.current];
      const now = frame?.t ?? performance.now();
      const current = stepPhaseRef.current;
      // No results at all (tab hidden, worker stalled) must not count toward a countdown or a
      // timed test: after a long gap, re-check the position from scratch.
      if (
        frame &&
        (current === 'countdown' || current === 'capture') &&
        now - lastSeen.current > LOST_MS
      ) {
        lastSeen.current = now;
        setHint({ ok: false, text: 'Welcome back. Get into position to restart this test.' });
        enterStepPhase('position', now);
        say(WELCOME_BACK_LINE, { interrupt: true });
        coach.current = { ...coach.current, lastSpoke: performance.now() };
        return;
      }
      if (frame) lastSeen.current = now;
      if (current === 'position' || current === 'countdown') {
        // Once the countdown runs, looser limits keep normal wobble from cancelling it.
        const framing = checkFraming(step, frame, current === 'countdown');
        setHint({ ok: framing.ok, text: framing.hint });
        setTone(framing.ok ? TONE.ok : TONE.idle);
        if (current === 'position') {
          if (!framing.ok) readySince.current = null;
          else if (readySince.current === null) {
            readySince.current = now;
            // One "perfect, hold it" per test, and never over the step introduction.
            if (!voiceBusy()) {
              const ready = readyLine(coach.current, performance.now(), indexRef.current);
              coach.current = ready.memory;
              if (ready.line) say(ready.line);
            }
          }
          // Let the spoken instructions finish before the countdown talks over them.
          else if (
            now - readySince.current >= READY_MS &&
            (!voiceBusy() || now - phaseStart.current > INTRO_MAX_MS)
          )
            enterStepPhase('countdown', now);
          return;
        }
        if (!framing.ok) {
          lostSince.current ??= now;
          if (now - lostSince.current > COUNTDOWN_GRACE_MS) {
            setHint({ ok: false, text: `Countdown stopped. ${framing.hint}` });
            enterStepPhase('position', now);
            // Say what to fix straight away, as part of the reset (it counts as a correction).
            const fix = correction(
              { ...coach.current, lastSpoke: -Infinity },
              framing.hint,
              performance.now(),
            );
            coach.current = fix.memory;
            say(fix.line ? [RESET_LINE, fix.line] : RESET_LINE, { interrupt: true });
          }
          return;
        }
        lostSince.current = null;
        const elapsed = now - phaseStart.current;
        setCount(Math.max(1, 3 - Math.floor(elapsed / 1000)));
        if (elapsed >= COUNTDOWN_MS) enterStepPhase('capture', now);
        return;
      }
      if (current === 'capture') {
        if (frame) captured.current.push(frame);
        else if (now - lastSeen.current > LOST_MS) {
          setHint({ ok: false, text: 'Lost you. Get back into position to restart this test.' });
          enterStepPhase('position', now);
          say(LOST_LINE, { interrupt: true });
          coach.current = { ...coach.current, lastSpoke: performance.now() };
          return;
        }
        const progress = liveProgress(step, captured.current, now - phaseStart.current);
        setLive({ readout: progress.readout, progress: progress.progress });
        if (progress.done) completeStep();
      }
    },
    [completeStep, enterStepPhase, say, voiceBusy],
  );

  const { video, canvas, status, error, start, stop } = usePoseCamera(onFrame, tone);

  function begin() {
    // Speech has to start inside this tap (iOS), so the first line is said right here.
    primeVoice(introLine(SCAN_STEPS[0].id, 0, SCAN_STEPS.length));
    setPrevious(parseSnapshot(rawStored()));
    resultsRef.current = [];
    setResults([]);
    setReport(null);
    phaseRef.current = 'scan';
    setPhase('scan');
    goTo(0, [], false);
    lastSeen.current = performance.now();
    void start();
  }

  function skip() {
    const step = SCAN_STEPS[indexRef.current];
    const all = record({ id: step.id, status: 'skipped', metrics: [], frames: 0 });
    goTo(indexRef.current + 1, all);
  }

  function retry() {
    if (advanceTimer.current) clearTimeout(advanceTimer.current);
    advanceTimer.current = null;
    setLastResult(null);
    setHint({ ok: false, text: SCAN_STEPS[indexRef.current].setup });
    enterStepPhase('position');
    coach.current = { ...freshMemory(), lastSpoke: performance.now() };
    announced.current = new Set();
    say(RETRY_LINE, { interrupt: true });
  }

  function finishNow() {
    const done = new Set(resultsRef.current.map((r) => r.id));
    const all = [
      ...resultsRef.current,
      ...SCAN_STEPS.filter((s) => !done.has(s.id)).map((s): StepResult => ({
        id: s.id,
        status: 'skipped',
        metrics: [],
        frames: 0,
      })),
    ];
    if (advanceTimer.current) clearTimeout(advanceTimer.current);
    finishScan(all);
  }

  function exit() {
    if (advanceTimer.current) clearTimeout(advanceTimer.current);
    stopVoice();
    phaseRef.current = 'intro';
    setPhase('intro');
  }

  // The camera is released as soon as the scan ends (report or exit), not only on unmount.
  useEffect(() => {
    if (phase !== 'scan') stop();
  }, [phase, stop]);

  // Bring the whole camera view on screen once it is live (short landscape phones especially).
  // Waiting for "ready" matters: the page reflows while the camera starts, which cancels an
  // earlier scroll.
  useEffect(() => {
    if (phase === 'scan' && status === 'ready')
      document.getElementById('body-scan-camera')?.scrollIntoView({ block: 'start' });
  }, [phase, status]);

  // ----- Spoken guidance: the phone is 2–3 m away, so what matters is also said out loud. -----
  const step = SCAN_STEPS[index];
  // A correction is said once it has held for a moment, never on every flicker, and the
  // coach memory stops it from being repeated (longer waits, other words, at most three times).
  useEffect(() => {
    if (phase !== 'scan' || status !== 'ready' || stepPhase !== 'position' || hint.ok) return;
    // The step's setup line was already said in the introduction.
    if (hint.text === step.setup) return;
    const timer = setTimeout(() => {
      if (voiceBusy()) return;
      const fix = correction(coach.current, hint.text, performance.now());
      coach.current = fix.memory;
      if (fix.line) say(fix.line);
    }, HINT_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [phase, status, stepPhase, hint.ok, hint.text, step.setup, say, voiceBusy]);
  useEffect(() => {
    if (phase !== 'scan' || stepPhase !== 'countdown') return;
    beep('tick');
    say(countLine(count), { interrupt: true });
  }, [phase, stepPhase, count, say, beep]);
  useEffect(() => {
    if (phase !== 'scan' || stepPhase !== 'capture') return;
    beep('go');
    say(goLine(step.id), { interrupt: true });
  }, [phase, stepPhase, step.id, say, beep]);
  // Counting squat reps out loud, and a few words of encouragement in the long tests.
  useEffect(() => {
    if (phase !== 'scan' || stepPhase !== 'capture') return;
    const n = parseInt(live.readout, 10);
    const reps = step.id === 'squat' && Number.isFinite(n) ? n : null;
    const seconds =
      step.id === 'squat'
        ? Math.floor(live.progress * step.seconds)
        : /s$/.test(live.readout) && Number.isFinite(n)
          ? n
          : null;
    if (reps && !announced.current.has(`rep-${reps}`)) {
      announced.current.add(`rep-${reps}`);
      say(repLine(reps), { interrupt: true });
    }
    if (seconds !== null && !announced.current.has(`s-${seconds}`)) {
      const line = progressLine(step.id, seconds);
      if (line) {
        announced.current.add(`s-${seconds}`);
        say(line);
      }
    }
  }, [phase, stepPhase, live.readout, live.progress, step, say]);
  useEffect(() => {
    if (!lastResult) return;
    beep('done');
    const scores = lastResult.metrics.map((m) => m.score);
    const band = scores.length
      ? rating(scores.reduce((sum, score) => sum + score, 0) / scores.length)
      : null;
    say(
      resultLines(
        lastResult.id,
        lastResult.status,
        band,
        indexRef.current === SCAN_STEPS.length - 1,
        indexRef.current,
      ),
      { interrupt: true },
    );
  }, [lastResult, say, beep]);
  useEffect(() => {
    if (phase === 'report') say(REPORT_LINE, { interrupt: true });
  }, [phase, say]);

  // Keep the screen awake while the phone stands across the room.
  useEffect(() => {
    if (phase !== 'scan' || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;
    const acquire = () => {
      if (document.visibilityState !== 'visible') return;
      navigator.wakeLock
        .request('screen')
        .then((sentinel) => {
          if (cancelled) void sentinel.release();
          else lock = sentinel;
        })
        .catch(() => {
          /* Battery saver or no permission: the scan still works. */
        });
    };
    acquire();
    document.addEventListener('visibilitychange', acquire);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', acquire);
      void lock?.release();
    };
  }, [phase]);
  useEffect(
    () => () => {
      if (advanceTimer.current) clearTimeout(advanceTimer.current);
    },
    [],
  );

  const scanProfile: ScanProfile = {
    heightCm: Number(profile.heightCm) || undefined,
    weightKg: Number(profile.weightKg) || undefined,
  };
  const ring = 2 * Math.PI * 54;
  const doneIds = new Set(results.map((r) => r.id));

  return (
    <div className={f.scan} data-phase={phase}>
      {phase === 'intro' && (
        <section className={f.intro} aria-labelledby="scan-intro-title">
          <div className={f.introCopy}>
            <span className={f.badge}>
              <ScanLine size={14} aria-hidden="true" /> Geez Fitness Check · free
            </span>
            <h1 id="scan-intro-title" className={f.title}>
              Know your body <em>before</em> you train.
            </h1>
            <p className={f.lead}>
              Eight guided camera tests in about four minutes. You get a score for posture,
              mobility, balance and strength, what to fix first, and the exact drills to fix it.
            </p>
            {lastScan && (
              <p className={f.previous}>
                Your last check on this device: <strong>{lastScan.overall}/100</strong> on{' '}
                {new Date(lastScan.createdAt).toLocaleDateString(undefined, {
                  day: 'numeric',
                  month: 'short',
                })}
                . Check again to see your progress.
              </p>
            )}
            <button type="button" className={f.cta} onClick={begin}>
              <Camera size={20} aria-hidden="true" /> Start the check
            </button>
            <p className={f.privacy}>
              <Lock size={14} aria-hidden="true" /> Runs on this device. No video is uploaded,
              recorded or stored.
            </p>
          </div>
          <div className={f.introSide}>
            <h2 className={f.sideTitle}>Before you start</h2>
            <ul className={f.prep}>
              <li>
                <Smartphone size={18} aria-hidden="true" />
                <span>
                  <strong>Prop the phone or laptop</strong> at waist height, 2–3 m away. Landscape
                  works best on a phone.
                </span>
              </li>
              <li>
                <Lightbulb size={18} aria-hidden="true" />
                <span>
                  <strong>Bright, even light</strong> in front of you, not behind you.
                </span>
              </li>
              <li>
                <Shirt size={18} aria-hidden="true" />
                <span>
                  <strong>Fitted clothes</strong> so your joints are easy to see. Clear a space near
                  a wall for the balance tests.
                </span>
              </li>
            </ul>
            <fieldset className={f.profile}>
              <legend>
                <Ruler size={16} aria-hidden="true" /> Optional: height and weight
              </legend>
              <label>
                Height (cm)
                <input
                  inputMode="decimal"
                  value={profile.heightCm}
                  onChange={(e) => setProfile({ ...profile, heightCm: e.target.value })}
                  placeholder="170"
                />
              </label>
              <label>
                Weight (kg)
                <input
                  inputMode="decimal"
                  value={profile.weightKg}
                  onChange={(e) => setProfile({ ...profile, weightKg: e.target.value })}
                  placeholder="70"
                />
              </label>
              <small>Adds BMI context to your report. Stays on this device.</small>
            </fieldset>
            <ol className={f.testList} aria-label="The eight tests">
              {SCAN_STEPS.map((s, i) => (
                <li key={s.id}>
                  <span>{String(i + 1).padStart(2, '0')}</span>
                  <div>
                    <strong>{s.title}</strong>
                    <small>{s.measures}</small>
                  </div>
                </li>
              ))}
            </ol>
            <p className={f.safety}>
              Move within what feels comfortable and stop if anything hurts. This is a coaching
              estimate, not a medical assessment.
            </p>
          </div>
        </section>
      )}

      {/* Mounted for the whole visit: hidden, never remounted, while not scanning. */}
      <section
        id="body-scan-camera"
        className={f.scanner}
        aria-label="Fitness check camera"
        hidden={phase !== 'scan'}
        data-step-phase={stepPhase}
      >
        <div
          className={f.stage}
          data-ready={
            status === 'ready' &&
            ((stepPhase === 'position' && hint.ok) ||
              stepPhase === 'countdown' ||
              stepPhase === 'capture')
              ? ''
              : undefined
          }
        >
          <video ref={video} className={f.video} muted playsInline aria-hidden="true" />
          <canvas ref={canvas} className={f.canvas} aria-hidden="true" />
          <div className={f.scanLine} aria-hidden="true" />
          {phase === 'scan' && voiceSupported && (
            <button
              type="button"
              className={f.voice}
              onClick={toggleVoice}
              aria-pressed={voiceOn}
              aria-label="Voice guide"
              title={voiceOn ? 'Voice guide on' : 'Voice guide off'}
            >
              {voiceOn ? (
                <Volume2 size={22} aria-hidden="true" />
              ) : (
                <VolumeX size={22} aria-hidden="true" />
              )}
            </button>
          )}
          {status === 'starting' && (
            <div className={f.center}>
              <span className={f.spinner} aria-hidden="true" />
              <p>Starting the camera and the body model…</p>
              <small>Allow camera access when your browser asks.</small>
            </div>
          )}
          {status === 'error' && (
            <div className={f.center} role="alert">
              <p>{error}</p>
              <button type="button" className={f.cta} onClick={() => void start()}>
                <RotateCcw size={18} aria-hidden="true" /> Retry camera
              </button>
            </div>
          )}
          {status === 'ready' && (
            <>
              <p className={f.hint} data-ok={hint.ok || undefined} role="status">
                {hint.ok ? <Check size={18} aria-hidden="true" /> : null}
                {stepPhase === 'capture' ? step.cue : hint.text}
              </p>
              {stepPhase === 'position' && !hint.ok && (
                // Large enough to read from where you stand: the test, what to do, a demo.
                <div className={f.stageCard} aria-hidden="true">
                  <div className={f.stageFigure}>
                    <ScanFigure step={step.id} animate={phase === 'scan'} />
                  </div>
                  <div>
                    <span className={f.stageStep}>
                      {index + 1}/{SCAN_STEPS.length} · {step.title}
                    </span>
                    <p className={f.stageSetup}>{step.setup}</p>
                  </div>
                </div>
              )}
              {stepPhase === 'countdown' && (
                <div className={f.countdown} aria-live="assertive">
                  <b key={count}>{count}</b>
                  <small>{step.cue}</small>
                </div>
              )}
              {stepPhase === 'capture' && (
                <div className={f.liveRing} aria-live="polite">
                  <svg viewBox="0 0 120 120" aria-hidden="true">
                    <circle cx="60" cy="60" r="54" className={f.ringTrack} />
                    <circle
                      cx="60"
                      cy="60"
                      r="54"
                      className={f.ringFill}
                      strokeDasharray={ring}
                      strokeDashoffset={ring * (1 - live.progress)}
                    />
                  </svg>
                  <b>{live.readout}</b>
                </div>
              )}
              {stepPhase === 'saved' && lastResult && (
                <div className={f.saved} role="status">
                  <Check size={28} aria-hidden="true" />
                  <strong>
                    {lastResult.status === 'done' ? `${step.title} done` : 'Could not measure that'}
                  </strong>
                  {lastResult.status === 'done' ? (
                    <ul>
                      {lastResult.metrics.slice(0, 3).map((m) => (
                        <li key={m.id}>
                          {m.label}: <b>{m.detail}</b>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>{lastResult.note}</p>
                  )}
                  <button type="button" className={f.textButton} onClick={retry}>
                    <RotateCcw size={16} aria-hidden="true" /> Redo this test
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        <aside className={f.guide} aria-label="Current test">
          <div
            className={f.progress}
            role="img"
            aria-label={`Test ${index + 1} of ${SCAN_STEPS.length}`}
          >
            {SCAN_STEPS.map((s, i) => (
              <span
                key={s.id}
                data-state={doneIds.has(s.id) ? 'done' : i === index ? 'current' : undefined}
              />
            ))}
          </div>
          <span className={f.stepCount}>
            Test {index + 1} of {SCAN_STEPS.length}
          </span>
          <h2 className={f.stepTitle}>{step.title}</h2>
          <p className={f.stepMeasures}>{step.measures}</p>
          {voiceOn && voiceStatus === 'unavailable' && (
            <p className={f.voiceNote} role="status">
              Can’t hear the coach? Turn the volume up. If it stays silent, this browser has no
              speech voice (check your phone’s text-to-speech settings). The beeps and the screen
              still guide you.
            </p>
          )}
          <div className={f.figureWrap}>
            <ScanFigure step={step.id} animate={phase === 'scan'} />
          </div>
          <ol className={f.how}>
            {step.how.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ol>
          <div className={f.guideActions}>
            <button type="button" className={f.secondary} onClick={skip}>
              <SkipForward size={16} aria-hidden="true" /> Skip test
            </button>
            {results.some((r) => r.status === 'done') && (
              <button type="button" className={f.secondary} onClick={finishNow}>
                See my report <ChevronRight size={16} aria-hidden="true" />
              </button>
            )}
            <button type="button" className={f.close} onClick={exit} aria-label="Stop the scan">
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          {index < SCAN_STEPS.length - 1 && (
            <p className={f.next}>
              Next: {SCAN_STEPS[index + 1].title} <ArrowRight size={14} aria-hidden="true" />
            </p>
          )}
        </aside>
      </section>

      {phase === 'report' && report && (
        <ScanReportView
          report={report}
          previous={previous}
          profile={scanProfile}
          onRestart={() => {
            begin();
          }}
        />
      )}
    </div>
  );
}
