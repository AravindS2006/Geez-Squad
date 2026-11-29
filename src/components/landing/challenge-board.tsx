'use client';
/** Challenge of the month with a live countdown, and the monthly achievers podium. */
import { useEffect, useState } from 'react';
import { ArrowUpRight, Crown, Flame, Medal, Trophy } from 'lucide-react';
import { achievers, monthlyChallenges } from '@/lib/landing-content';
import { STUDIO_TIME_ZONE, untilMonthEnd } from '@/lib/brand-moments';
import s from './landing.module.css';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function ChallengeBoard({ initialNow }: { initialNow: string }) {
  const [now, setNow] = useState(() => new Date(initialNow));
  const [zone, setZone] = useState(STUDIO_TIME_ZONE);
  useEffect(() => {
    const sync = () => {
      try {
        setZone(Intl.DateTimeFormat().resolvedOptions().timeZone || STUDIO_TIME_ZONE);
      } catch {
        // keep the studio zone
      }
      setNow(new Date());
    };
    sync();
    const timer = setInterval(sync, 60000);
    return () => clearInterval(timer);
  }, []);
  const month = untilMonthEnd(now, zone);
  const challenge = monthlyChallenges[month.month - 1];
  const elapsed = Math.round((month.dayOfMonth / month.lastDay) * 100);
  const icons = [Crown, Flame, Medal];
  return (
    <div className={s.challengeGrid}>
      <article className={s.challengeCard} data-kind={challenge.kind}>
        <div className={s.challengeTop}>
          <span className={s.challengePill}>
            <Trophy size={15} aria-hidden="true" /> {MONTHS[month.month - 1]} challenge
          </span>
          <span className={s.challengeDays}>
            <b>{month.daysLeft}</b> {month.daysLeft === 1 ? 'day' : 'days'} left
          </span>
        </div>
        <h3>{challenge.title}</h3>
        <p>{challenge.tagline}</p>
        <dl className={s.challengeFacts}>
          <div>
            <dt>Goal</dt>
            <dd>{challenge.goal}</dd>
          </div>
          <div>
            <dt>Every day</dt>
            <dd>{challenge.dailyTarget}</dd>
          </div>
        </dl>
        <ul className={s.chipsDark} aria-label="Challenge drills">
          {challenge.drills.map((drill) => (
            <li key={drill}>{drill}</li>
          ))}
        </ul>
        <div className={s.challengeMeter}>
          <span>Month progress</span>
          <div
            className={s.meterTrack}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={elapsed}
            aria-label="Share of the month elapsed"
          >
            <span style={{ width: `${elapsed}%` }} />
          </div>
          <small>
            Day {month.dayOfMonth} of {month.lastDay}
          </small>
        </div>
        <a className={s.ctaLime} href="/login">
          Join the challenge in the app <ArrowUpRight size={18} aria-hidden="true" />
        </a>
      </article>
      <div className={s.achievers}>
        <div className={s.achieversHead}>
          <span className={s.eyebrow}>Monthly achievers</span>
          <h3>The squad’s wall of fame</h3>
          <p>Every month we celebrate consistency, breakthroughs and pure grit.</p>
        </div>
        <ol className={s.podium}>
          {achievers.map((person, i) => {
            const Icon = icons[i % icons.length];
            return (
              <li
                key={`${person.title}-${i}`}
                className={s.achiever}
                style={{ '--i': i } as React.CSSProperties}
              >
                <span className={s.achieverIcon} aria-hidden="true">
                  <Icon size={20} />
                </span>
                <div>
                  <small>{person.title}</small>
                  <strong>{person.name}</strong>
                  <p>{person.highlight}</p>
                </div>
                <span className={s.achieverMetric}>{person.metric}</span>
                {person.sample && <span className={s.sampleTagInline}>Sample</span>}
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
