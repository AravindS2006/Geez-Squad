/**
 * Landing section for the Geez Body Scan: a scanner-style panel with an animated body map
 * (joints, a sweeping scan line, live-looking readouts and a score ring) beside what the scan
 * measures. Static markup and CSS only; the loops pause when the zone sleeps, stop in lite
 * motion and stand still under reduced motion. The numbers are an illustration, labelled so.
 */
import Link from 'next/link';
import { ArrowUpRight, Lock, ScanLine, Timer, Smartphone } from 'lucide-react';
import { SCAN_STEPS } from '@/lib/body-check';
import t from './scan-teaser.module.css';

// A front-facing body, 300 × 420 view box.
const J: Record<string, [number, number]> = {
  head: [150, 52],
  neck: [150, 88],
  ls: [196, 104],
  rs: [104, 104],
  le: [214, 170],
  re: [86, 170],
  lw: [222, 232],
  rw: [78, 232],
  lh: [178, 222],
  rh: [122, 222],
  lk: [182, 310],
  rk: [118, 310],
  la: [184, 392],
  ra: [116, 392],
};
const BONES = [
  ['neck', 'ls'],
  ['neck', 'rs'],
  ['ls', 'le'],
  ['le', 'lw'],
  ['rs', 're'],
  ['re', 'rw'],
  ['ls', 'lh'],
  ['rs', 'rh'],
  ['lh', 'rh'],
  ['lh', 'lk'],
  ['lk', 'la'],
  ['rh', 'rk'],
  ['rk', 'ra'],
] as const;

const READOUTS = [
  { label: 'Shoulders', value: '1.2°', note: 'level', x: '4%', y: '20%' },
  { label: 'Overhead reach', value: '172°', note: 'excellent', x: '66%', y: '12%' },
  { label: 'Squat depth', value: '96%', note: 'parallel', x: '0%', y: '58%' },
  { label: 'Balance', value: '30 s', note: 'steady', x: '68%', y: '62%', phoneY: '44%' },
];

export function ScanTeaser() {
  return (
    <div className={t.panel}>
      <div className={t.copy}>
        <span className={t.badge}>
          <ScanLine size={14} aria-hidden="true" /> New · free · no sign-up
        </span>
        <h2 id="scan-title" className={t.title}>
          Your fitness, <em>checked</em> in 4 minutes.
        </h2>
        <p className={t.lead}>
          Stand in front of your phone or laptop camera and follow eight guided tests. The Geez
          Fitness Check reads your posture, mobility, balance and strength, then hands you a scored
          report with what to fix first and exactly how.
        </p>
        <ul className={t.facts}>
          <li>
            <Smartphone size={18} aria-hidden="true" />
            <span>
              <strong>Just a camera.</strong> No wearables, no equipment.
            </span>
          </li>
          <li>
            <Timer size={18} aria-hidden="true" />
            <span>
              <strong>Fully guided.</strong> It tells you where to stand and when to move.
            </span>
          </li>
          <li>
            <Lock size={18} aria-hidden="true" />
            <span>
              <strong>Private.</strong> Analysed on your device. No video is uploaded or saved.
            </span>
          </li>
        </ul>
        <div className={t.actions}>
          <Link className={t.cta} href="/scan">
            Start my fitness check <ArrowUpRight size={20} aria-hidden="true" />
          </Link>
          <span className={t.small}>Works on phones and laptops in Chrome, Edge and Safari</span>
        </div>
      </div>

      <div className={t.stage} aria-hidden="true">
        <div className={t.grid} />
        <svg className={t.body} viewBox="0 0 300 420">
          <circle cx={J.head[0]} cy={J.head[1]} r="26" className={t.headRing} />
          {BONES.map(([a, b]) => (
            <line
              key={`${a}-${b}`}
              x1={J[a][0]}
              y1={J[a][1]}
              x2={J[b][0]}
              y2={J[b][1]}
              className={t.bone}
            />
          ))}
          {Object.entries(J)
            .filter(([k]) => k !== 'head')
            .map(([k, [x, y]], i) => (
              <circle
                key={k}
                cx={x}
                cy={y}
                r="6"
                className={t.joint}
                style={{ '--i': i } as React.CSSProperties}
              />
            ))}
          <line x1="96" y1="104" x2="204" y2="104" className={t.guide} />
          <line x1="114" y1="222" x2="186" y2="222" className={t.guide} />
        </svg>
        <span className={t.sweep} />
        {READOUTS.map((r, i) => (
          <span
            key={r.label}
            className={t.readout}
            style={
              {
                left: r.x,
                '--y': r.y,
                '--y-phone': 'phoneY' in r ? r.phoneY : r.y,
                '--i': i,
              } as React.CSSProperties
            }
          >
            <small>{r.label}</small>
            <b>{r.value}</b>
            <em>{r.note}</em>
          </span>
        ))}
        <span className={t.score}>
          <svg viewBox="0 0 120 120">
            <circle cx="60" cy="60" r="52" className={t.scoreTrack} />
            <circle cx="60" cy="60" r="52" className={t.scoreFill} pathLength={100} />
          </svg>
          <b>82</b>
          <small>Strong base</small>
        </span>
        <span className={t.sample}>Sample report</span>
      </div>

      <ol className={t.tests} aria-label="The eight tests">
        {SCAN_STEPS.map((step, i) => (
          <li key={step.id}>
            <span>{String(i + 1).padStart(2, '0')}</span>
            {step.title}
          </li>
        ))}
      </ol>
    </div>
  );
}
