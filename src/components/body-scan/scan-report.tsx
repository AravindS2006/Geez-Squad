'use client';
/**
 * The Geez Body Scan report: overall score and level, the four category scores, what to fix
 * first (with why and the drills), what is already working, every measurement, a five-week
 * plan, and the next step (book a trial, send the summary to the studio, save as PDF).
 */
import {
  ArrowUpRight,
  CalendarRange,
  Download,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  bodyContext,
  RATING_LABEL,
  rating,
  reportMessage,
  stepById,
  type ScanProfile,
  type ScanReport,
  type ScanSnapshot,
} from '@/lib/body-check';
import { whatsappLink } from '@/lib/contact';
import { AssistantButton } from '@/components/assistant/assistant';
import { WhatsAppGlyph } from '@/components/landing/social-icons';
import f from './body-scan.module.css';

function ScoreRing({ score, size = 168 }: { score: number; size?: number }) {
  const r = 70;
  const c = 2 * Math.PI * r;
  return (
    <span className={f.scoreRing} style={{ width: size, height: size }}>
      <svg viewBox="0 0 160 160" aria-hidden="true">
        <circle cx="80" cy="80" r={r} className={f.ringTrack} />
        <circle
          cx="80"
          cy="80"
          r={r}
          className={f.reportRingFill}
          data-rating={rating(score)}
          strokeDasharray={c}
          strokeDashoffset={c * (1 - score / 100)}
        />
      </svg>
      <b>{score}</b>
      <small>of 100</small>
    </span>
  );
}

const dateLabel = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

export function ScanReportView({
  report,
  previous,
  profile,
  onRestart,
}: {
  report: ScanReport;
  previous: ScanSnapshot | null;
  profile: ScanProfile;
  onRestart: () => void;
}) {
  const body = bodyContext(profile);
  const delta = previous ? report.overall - previous.overall : null;
  const message = reportMessage(report);
  const scored = report.completed > 0;
  return (
    <article className={f.report} aria-labelledby="report-title">
      <header className={f.reportHead}>
        <div>
          <span className={f.badge}>Geez Fitness Check · {dateLabel(report.createdAt)}</span>
          <h1 id="report-title" className={f.title}>
            {scored ? (
              <>
                {report.level.label} <em>report</em>
              </>
            ) : (
              <>
                Let’s <em>try again</em>
              </>
            )}
          </h1>
          <p className={f.lead}>{report.summary}</p>
          {delta !== null && scored && (
            <p className={f.delta} data-up={delta >= 0 || undefined}>
              {delta >= 0 ? (
                <TrendingUp size={18} aria-hidden="true" />
              ) : (
                <TrendingDown size={18} aria-hidden="true" />
              )}
              {delta === 0
                ? 'Same score as your last check'
                : `${delta > 0 ? '+' : ''}${delta} since your last check (${dateLabel(previous!.createdAt)})`}
            </p>
          )}
        </div>
        {scored && <ScoreRing score={report.overall} />}
      </header>

      {scored && (
        <section className={f.categories} aria-label="Scores by area">
          {report.categories.map((c) => {
            const before = previous?.categories[c.id];
            return (
              <div
                key={c.id}
                className={f.category}
                data-rating={c.score === null ? undefined : rating(c.score)}
              >
                <span>{c.label}</span>
                <b>{c.score ?? '–'}</b>
                <span className={f.bar} aria-hidden="true">
                  <i style={{ width: `${c.score ?? 0}%` }} />
                </span>
                <small>
                  {c.score === null
                    ? 'Not measured'
                    : `${RATING_LABEL[rating(c.score)]}${
                        before !== undefined && before !== c.score
                          ? ` · ${c.score - before > 0 ? '+' : ''}${c.score - before} vs last`
                          : ''
                      }`}
                </small>
              </div>
            );
          })}
        </section>
      )}

      {report.priorities.length > 0 && (
        <section className={f.block} aria-labelledby="fix-title">
          <h2 id="fix-title" className={f.blockTitle}>
            <Target size={22} aria-hidden="true" /> Fix these first
          </h2>
          <ol className={f.priorities}>
            {report.priorities.map((p, i) => (
              <li key={p.metric.id} className={f.priority}>
                <span className={f.priorityNumber}>{String(i + 1).padStart(2, '0')}</span>
                <div>
                  <h3>{p.title}</h3>
                  <p className={f.measured}>
                    {p.metric.detail} ·{' '}
                    <b>
                      {p.metric.value}
                      {p.metric.unit === 's' || p.metric.unit === 'reps'
                        ? ` ${p.metric.unit}`
                        : p.metric.unit}
                    </b>{' '}
                    <span data-rating={rating(p.metric.score)}>
                      {RATING_LABEL[rating(p.metric.score)]}
                    </span>
                  </p>
                  <p>{p.why}</p>
                  <ul className={f.fixes}>
                    {p.fixes.map((fix) => (
                      <li key={fix.name}>
                        <strong>{fix.name}</strong>
                        <span>{fix.dose}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      {report.strengths.length > 0 && (
        <section className={f.block} aria-labelledby="strength-title">
          <h2 id="strength-title" className={f.blockTitle}>
            <Sparkles size={22} aria-hidden="true" /> What’s already working
          </h2>
          <ul className={f.strengths}>
            {report.strengths.map((m) => (
              <li key={m.id}>
                <strong>{m.label}</strong>
                <span>{m.detail}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {scored && (
        <section className={f.block} aria-labelledby="all-title">
          <h2 id="all-title" className={f.blockTitle}>
            Every measurement
          </h2>
          <div className={f.tableWrap}>
            <table className={f.table}>
              <thead>
                <tr>
                  <th scope="col">Measure</th>
                  <th scope="col">Result</th>
                  <th scope="col">Value</th>
                  <th scope="col">Score</th>
                </tr>
              </thead>
              <tbody>
                {report.metrics.map((m) => (
                  <tr key={m.id}>
                    <th scope="row">{m.label}</th>
                    <td>{m.detail}</td>
                    <td>
                      {m.value}
                      {m.unit === 's' || m.unit === 'reps' ? ` ${m.unit}` : m.unit}
                    </td>
                    <td>
                      <span className={f.chip} data-rating={rating(m.score)}>
                        {m.score} · {RATING_LABEL[rating(m.score)]}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {body && (
            <p className={f.bodyContext}>
              From your height and weight: BMI <b>{body.bmi}</b> ({body.band}, Asia-Pacific
              cut-offs). BMI ignores muscle, so a coach reads it alongside your check.
            </p>
          )}
        </section>
      )}

      {scored && (
        <section className={f.block} aria-labelledby="plan-title">
          <h2 id="plan-title" className={f.blockTitle}>
            <CalendarRange size={22} aria-hidden="true" /> Your next five weeks
          </h2>
          <ol className={f.plan}>
            {report.plan.map((week) => (
              <li key={week.weeks}>
                <span>{week.weeks}</span>
                <strong>{week.focus}</strong>
                <ul>
                  {week.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
          <p className={f.programPick}>
            Best fit at Geez Squad: <strong>{report.program}</strong>, coached one-on-one in the
            studio or live online.
          </p>
        </section>
      )}

      {(report.notes.length > 0 || report.skipped.length > 0 || report.unclear.length > 0) && (
        <section className={f.notes} aria-label="Notes about this scan">
          {report.unclear.length > 0 && (
            <p>
              Not clear enough to measure:{' '}
              {report.unclear.map((id) => stepById(id).title).join(', ')}. Better light and your
              whole body in view usually fixes it.
            </p>
          )}
          {report.skipped.length > 0 && (
            <p>Skipped: {report.skipped.map((id) => stepById(id).title).join(', ')}.</p>
          )}
          {report.notes.map((note) => (
            <p key={note}>{note}</p>
          ))}
        </section>
      )}

      <section className={f.reportActions} aria-label="Next steps">
        <AssistantButton
          className={f.cta}
          preset={{
            intent: 'demo',
            program: report.program,
            ...(profile.heightCm ? { heightCm: String(profile.heightCm) } : {}),
            ...(profile.weightKg ? { weightKg: String(profile.weightKg) } : {}),
          }}
        >
          Review it with a coach, free <ArrowUpRight size={20} aria-hidden="true" />
        </AssistantButton>
        {scored && (
          <a
            className={f.whatsapp}
            href={whatsappLink(message)}
            target="_blank"
            rel="noopener noreferrer"
          >
            <WhatsAppGlyph /> Send my results to the studio
          </a>
        )}
        {scored && (
          <button type="button" className={f.secondary} onClick={() => window.print()}>
            <Download size={16} aria-hidden="true" /> Save as PDF
          </button>
        )}
        <button type="button" className={f.secondary} onClick={onRestart}>
          <RotateCcw size={16} aria-hidden="true" /> Check again
        </button>
      </section>
      <p className={f.disclaimer}>
        <ShieldCheck size={14} aria-hidden="true" /> Measured from one camera on your device. Scores
        are estimates for a coaching conversation, not a medical or physiotherapy assessment. Only
        the short text summary is sent, and only if you tap “Send my results”.
      </p>
    </article>
  );
}
