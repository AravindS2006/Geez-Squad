'use client';
import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowUpRight, Crown, Trophy } from 'lucide-react';
import type { Achiever, MonthlyChallenge } from '@/lib/landing-content';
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

function daysLeft(now: Date) {
  const ist = new Date(now.getTime() + 330 * 60_000);
  const end = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth() + 1, 1);
  const start = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), 1);
  const today = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate());
  return {
    // Today counts, so the last day of the month shows "1 day left".
    left: Math.max(1, Math.round((end - today) / 86_400_000)),
    total: Math.round((end - start) / 86_400_000),
    month: ist.getUTCMonth(),
  };
}

export function ChallengeBoard({
  challenge,
  nextChallenge,
  achievers,
  achieversMonth,
  initialNow,
}: {
  challenge: MonthlyChallenge;
  nextChallenge: MonthlyChallenge | null;
  achievers: Achiever[];
  achieversMonth: string | null;
  initialNow: string;
}) {
  const [now, setNow] = useState(() => new Date(initialNow));
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 3600_000);
    return () => clearInterval(timer);
  }, []);
  const { left, total, month } = daysLeft(now);
  const share = total ? left / total : 0;
  const achieverMonthLabel = achieversMonth
    ? `${MONTHS[Number(achieversMonth.slice(5)) - 1]} ${achieversMonth.slice(0, 4)}`
    : null;
  return (
    <div className={s.board}>
      <article className={s.challengeCard}>
        {challenge.photo && (
          <Image
            src={challenge.photo}
            alt=""
            fill
            sizes="(max-width: 760px) 100vw, 55vw"
            unoptimized
            className={s.challengePhoto}
          />
        )}
        <div className={s.challengeTop}>
          <span className={s.badgeLight}>
            <Trophy size={14} aria-hidden="true" /> {MONTHS[month]} challenge
          </span>
          <div
            className={s.countdown}
            style={{ '--share': share } as React.CSSProperties}
            aria-label={`${left} ${left === 1 ? 'day' : 'days'} left this month`}
          >
            <svg viewBox="0 0 44 44" aria-hidden="true">
              <circle cx="22" cy="22" r="19" />
              <circle cx="22" cy="22" r="19" className={s.countdownFill} />
            </svg>
            <span>
              <b>{left}</b>
              <small>{left === 1 ? 'day left' : 'days left'}</small>
            </span>
          </div>
        </div>
        <h3 className={s.challengeTitle}>{challenge.title}</h3>
        {challenge.tagline && <p className={s.challengeTagline}>{challenge.tagline}</p>}
        <div className={s.challengeActions}>
          <Link href="/quests" className={s.ctaLime}>
            Join the challenge <ArrowUpRight size={18} aria-hidden="true" />
          </Link>
          <span className={s.challengeNote}>Free · no account needed · studio or online</span>
        </div>
        {nextChallenge && (
          <p className={s.comingNext}>
            Coming next: <b>{nextChallenge.title}</b>
            {nextChallenge.tagline ? ` · ${nextChallenge.tagline}` : ''}
          </p>
        )}
      </article>

      <section className={s.fame} aria-labelledby="fame-title">
        <div className={s.fameHead}>
          <span className={s.kicker}>
            <Crown size={14} aria-hidden="true" /> Monthly achievers
          </span>
          <h3 id="fame-title">Wall of fame</h3>
          <p>{achieverMonthLabel ?? 'Every month we celebrate consistency and breakthroughs.'}</p>
        </div>
        <ul className={s.fameList}>
          {achievers.map((person, index) => (
            <li
              key={person.id ?? `${person.title}-${index}`}
              className={s.fameCard}
              style={{ '--i': index } as React.CSSProperties}
            >
              <span className={s.famePhoto}>
                {person.photo ? (
                  <Image
                    src={person.photo}
                    alt={person.name}
                    fill
                    sizes="96px"
                    unoptimized={person.photo.startsWith('/api/')}
                  />
                ) : (
                  <span aria-hidden="true">{index === 0 ? '🏆' : index === 1 ? '🔥' : '💪'}</span>
                )}
              </span>
              <div>
                <small>{person.title}</small>
                <strong>{person.name}</strong>
                <p>{person.highlight}</p>
              </div>
              <span className={s.fameMetric}>{person.metric}</span>
              {person.sample && <span className={s.sampleTag}>Sample</span>}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
