'use client';
/**
 * Functional mobility screen for visitors: the same six tests (and 0–3 scale) the coaches use
 * on day one, as a guided self-test. One test per step with setup, steps and what to look
 * for; the visitor taps what they saw. The result shows the Geez mobility score, a radar of
 * the six areas, the areas to work on first with drills, and a routine built from them.
 * A painful test is never scored as a weakness to train through: it asks them to get it
 * checked.
 */
import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  RotateCcw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { MOBILITY_TESTS, mobilityBand } from '@/lib/studio-floor';
import {
  AREA_LABEL,
  SELF_SCREEN,
  selfScreenResult,
  TEST_AREA,
  type MobilityAnswers,
  type MobilityArea,
} from '@/lib/fitness-tools';
import { AssistantButton } from '@/components/assistant/assistant';
import s from '../landing.module.css';
import l from './fitness-lab.module.css';

const LEVEL_TONE = ['pain', 'low', 'mid', 'top'] as const;
const RADAR_LABEL: Record<string, string> = {
  deepSquat: 'Squat',
  toeTouch: 'Hamstrings',
  shoulderReach: 'Shoulders',
  hipSwitch: 'Hips',
  ankleWall: 'Ankles',
  thoracic: 'T-spine',
};

/** A six-axis radar of the scores (0–3 each). */
function Radar({ scores }: { scores: Record<string, number> }) {
  const size = 240;
  const centre = size / 2;
  const radius = 86;
  const point = (index: number, value: number) => {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / MOBILITY_TESTS.length;
    const r = (radius * value) / 3;
    return [centre + r * Math.cos(angle), centre + r * Math.sin(angle)] as const;
  };
  const ring = (value: number) =>
    MOBILITY_TESTS.map((_, index) => point(index, value).join(',')).join(' ');
  const shape = MOBILITY_TESTS.map((test, index) =>
    point(index, Math.max(0.15, scores[test.id] ?? 0)).join(','),
  ).join(' ');
  return (
    <svg
      className={l.radar}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label="Your six mobility areas"
    >
      {[1, 2, 3].map((value) => (
        <polygon key={value} points={ring(value)} className={l.radarRing} />
      ))}
      {MOBILITY_TESTS.map((test, index) => {
        const [x, y] = point(index, 3);
        return <line key={test.id} x1={centre} y1={centre} x2={x} y2={y} className={l.radarRing} />;
      })}
      <polygon points={shape} className={l.radarShape} />
      {MOBILITY_TESTS.map((test, index) => {
        const [x, y] = point(index, 3.62);
        return (
          <text
            key={test.id}
            x={x}
            y={y}
            className={l.radarLabel}
            textAnchor="middle"
            dominantBaseline="middle"
          >
            {RADAR_LABEL[test.id]}
          </text>
        );
      })}
    </svg>
  );
}

function ScoreRing({ percent, label }: { percent: number; label: string }) {
  const circumference = 2 * Math.PI * 52;
  return (
    <div className={l.ring}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="60" r="52" className={l.ringTrack} />
        <circle
          cx="60"
          cy="60"
          r="52"
          className={l.ringValue}
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - percent / 100)}
        />
      </svg>
      <span className={l.ringText}>
        <b>{percent}</b>
        <small>{label}</small>
      </span>
    </div>
  );
}

export function MobilityScreen({
  onBuildRoutine,
}: {
  onBuildRoutine: (areas: MobilityArea[]) => void;
}) {
  const [step, setStep] = useState(-1);
  const [answers, setAnswers] = useState<MobilityAnswers>({});
  const result = selfScreenResult(answers);
  const test = MOBILITY_TESTS[step];

  if (step === -1)
    return (
      <div className={l.screenIntro}>
        <div>
          <span className={l.eyebrow}>The Geez mobility screen</span>
          <h3 className={l.h3}>
            How well do you <em>really</em> move?
          </h3>
          <p>
            Six quick tests, the same ones our coaches score on your first day. You need a wall, a
            bit of floor and five minutes. Score yourself honestly; your coach re-checks it in the
            studio.
          </p>
          <ul className={l.introList}>
            {MOBILITY_TESTS.map((item, index) => (
              <li key={item.id}>
                <span>{String(index + 1).padStart(2, '0')}</span>
                <strong>{item.name}</strong>
                <small>{item.area}</small>
              </li>
            ))}
          </ul>
          <button type="button" className={s.ctaLimeLarge} onClick={() => setStep(0)}>
            Start the screen <ArrowRight size={20} aria-hidden="true" />
          </button>
        </div>
        <div className={l.introArt} aria-hidden="true">
          <ScoreRing percent={72} label="Sample score" />
          <Radar
            scores={{
              deepSquat: 2,
              toeTouch: 3,
              shoulderReach: 1,
              hipSwitch: 2,
              ankleWall: 2,
              thoracic: 3,
            }}
          />
        </div>
      </div>
    );

  if (!test && result) {
    const band = mobilityBand(result.percent);
    const areas = [...new Set(result.focus.map((item) => TEST_AREA[item.id]))];
    return (
      <div className={l.result} aria-live="polite">
        <div className={l.resultHead}>
          <ScoreRing percent={result.percent} label="Geez score" />
          <div>
            <span className={l.eyebrow}>Your mobility</span>
            <h3 className={l.h3}>
              {band.label} <em>· {result.percent}/100</em>
            </h3>
            <p>
              {result.percent >= 85
                ? 'You move freely. Load that range with strength work and keep it with a short daily flow.'
                : result.percent >= 65
                  ? 'Good range with a couple of tight spots. Ten minutes a day on them will show in every lift.'
                  : 'A few areas are holding you back. That is exactly where our method starts: open them up, then build strength.'}
            </p>
          </div>
        </div>
        {result.painful.length > 0 && (
          <p className={l.warning} role="note">
            <ShieldAlert size={18} aria-hidden="true" />
            <span>
              <b>{result.painful.map((item) => item.name).join(', ')} hurt.</b> Pain is not
              tightness: get it checked by a doctor or physiotherapist before you train it. Our
              coaches will work around it until then.
            </span>
          </p>
        )}
        <div className={l.resultGrid}>
          <Radar scores={result.scores} />
          <ol className={l.focusList}>
            {MOBILITY_TESTS.map((item) => {
              const score = result.scores[item.id];
              return (
                <li key={item.id} data-tone={LEVEL_TONE[score]}>
                  <span
                    className={l.focusBar}
                    style={{ '--v': score / 3 } as React.CSSProperties}
                  />
                  <strong>{item.name}</strong>
                  <small>{item.levels[score]}</small>
                  {score > 0 && score < 3 && (
                    <span className={l.focusDrills}>
                      Try: {SELF_SCREEN[item.id].drills.slice(0, 2).join(' · ')}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
        <div className={l.actions}>
          <button
            type="button"
            className={s.ctaLime}
            onClick={() =>
              onBuildRoutine(areas.length ? areas : (['hips', 'spine'] as MobilityArea[]))
            }
          >
            <Sparkles size={18} aria-hidden="true" /> Build my daily routine
          </button>
          <AssistantButton
            className={s.ctaGhost}
            preset={{ intent: 'demo', program: 'Yoga & mobility' }}
          >
            Get it checked by a coach <ArrowUpRight size={16} aria-hidden="true" />
          </AssistantButton>
          <button
            type="button"
            className={s.textLink}
            onClick={() => {
              setAnswers({});
              setStep(0);
            }}
          >
            <RotateCcw size={15} aria-hidden="true" /> Retake
          </button>
        </div>
        {areas.length > 0 && (
          <p className={l.muted}>
            Work on first: {areas.map((area) => AREA_LABEL[area]).join(', ')}.
          </p>
        )}
      </div>
    );
  }

  if (!test) return null;
  const guide = SELF_SCREEN[test.id];
  const chosen = answers[test.id];
  return (
    <div className={l.screenStep}>
      <div className={l.progress} aria-hidden="true">
        {MOBILITY_TESTS.map((item, index) => (
          <span
            key={item.id}
            data-state={index < step ? 'done' : index === step ? 'now' : undefined}
          />
        ))}
      </div>
      <div className={l.stepGrid}>
        <div>
          <span className={l.eyebrow}>
            Test {step + 1} of {MOBILITY_TESTS.length} · {test.area}
          </span>
          <h3 className={l.h3}>{test.name}</h3>
          <p className={l.setup}>{guide.setup}</p>
          <ol className={l.steps}>
            {guide.steps.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ol>
          <p className={l.cue}>{guide.cue}</p>
        </div>
        <fieldset className={l.choices}>
          <legend>What did you see?</legend>
          {[3, 2, 1, 0].map((score) => (
            <button
              key={score}
              type="button"
              className={l.choice}
              data-tone={LEVEL_TONE[score]}
              aria-pressed={chosen === score}
              onClick={() => {
                setAnswers((current) => ({ ...current, [test.id]: score }));
                setStep(step + 1);
              }}
            >
              <span className={l.choiceScore}>{score === 0 ? '!' : score}</span>
              <span>
                <strong>{score === 0 ? 'It hurt' : test.levels[score]}</strong>
                <small>
                  {score === 3
                    ? 'Full range'
                    : score === 2
                      ? 'Nearly there'
                      : score === 1
                        ? 'Restricted'
                        : 'Stop the test here'}
                </small>
              </span>
            </button>
          ))}
        </fieldset>
      </div>
      <button type="button" className={s.textLink} onClick={() => setStep(step - 1)}>
        <ArrowLeft size={15} aria-hidden="true" />{' '}
        {step === 0 ? 'Back to the overview' : 'Previous test'}
      </button>
    </div>
  );
}
