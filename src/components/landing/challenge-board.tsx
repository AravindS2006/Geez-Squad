'use client';
/**
 * This month at Geez Squad: the monthly challenge poster with a live countdown, a public
 * join flow that guides newcomers to a studio kickoff (level → way in → kickoff slot → a
 * challenge pass with WhatsApp confirmation and a calendar file), and the monthly achievers'
 * wall of fame. No account is needed to look or to join.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowUpRight, CalendarPlus, Crown, Phone, Trophy, X } from 'lucide-react';
import type { Achiever, MonthlyChallenge } from '@/lib/landing-content';
import {
  CHALLENGE_LEVELS,
  CHALLENGE_MODES,
  KICKOFF_SLOTS,
  formatKickoffDay,
  kickoffDays,
  passCalendar,
  passCode,
  passMessage,
  slotLabel,
  type ChallengeLevel,
  type ChallengeMode,
  type KickoffSlot,
} from '@/lib/challenge-pass';
import { phoneLink, studioContact, whatsappLink } from '@/lib/contact';
import { useVisitorZone } from '@/components/use-visitor-zone';
import { WhatsAppGlyph } from './social-icons';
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

function JoinFlow({
  challenge,
  location,
  onClose,
}: {
  challenge: MonthlyChallenge;
  location: string;
  onClose: () => void;
}) {
  const [step, setStep] = useState(0);
  const [level, setLevel] = useState<ChallengeLevel | null>(null);
  const [mode, setMode] = useState<ChallengeMode | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [slot, setSlot] = useState<KickoffSlot>('evening');
  const [name, setName] = useState('');
  const zone = useVisitorZone();
  const [code] = useState(() => passCode());
  const now = useMemo(() => new Date(), []);
  const days = useMemo(() => kickoffDays(now), [now]);
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const handle = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key === 'Tab') {
        const items = Array.from(
          panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input') ??
            [],
        );
        const first = items[0];
        const last = items.at(-1);
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    window.addEventListener('keydown', handle);
    return () => {
      window.removeEventListener('keydown', handle);
      previous?.focus?.();
    };
  }, [onClose]);
  useEffect(() => {
    panel.current
      ?.querySelector<HTMLElement>('[data-step] button, [data-step] input, [data-step] a')
      ?.focus();
  }, [step]);

  const pass =
    level && mode && day
      ? { challenge: challenge.title, level, mode, day, slot, name, code }
      : null;
  const calendarHref = useMemo(() => {
    if (step < 4 || !level || !mode || !day) return null;
    const value = { challenge: challenge.title, level, mode, day, slot, name, code };
    return URL.createObjectURL(
      new Blob([passCalendar(value, location, now)], { type: 'text/calendar' }),
    );
  }, [step, level, mode, day, slot, name, code, challenge.title, location, now]);
  useEffect(
    () => () => {
      if (calendarHref) URL.revokeObjectURL(calendarHref);
    },
    [calendarHref],
  );
  const steps = ['Your level', 'Way in', 'Kickoff', 'You'];

  return (
    <div className={s.dialogLayer}>
      <button
        type="button"
        className={s.dialogBackdrop}
        aria-label="Close"
        tabIndex={-1}
        onClick={onClose}
      />
      <div
        ref={panel}
        className={s.joinDialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <button type="button" className={s.dialogClose} aria-label="Close" onClick={onClose}>
          <X size={20} aria-hidden="true" />
        </button>
        <span className={s.kicker}>Join the challenge</span>
        <h3 id={titleId}>{challenge.title}</h3>
        {step < 4 && (
          <ol className={s.joinSteps} aria-label="Steps">
            {steps.map((label, index) => (
              <li
                key={label}
                data-state={index < step ? 'done' : index === step ? 'current' : undefined}
                aria-current={index === step ? 'step' : undefined}
              >
                <span>{index + 1}</span>
                {label}
              </li>
            ))}
          </ol>
        )}
        <div data-step className={s.joinBody} key={step}>
          {step === 0 && (
            <>
              <p className={s.joinPrompt}>Where are you starting from? We scale it for you.</p>
              <div className={s.joinOptions}>
                {CHALLENGE_LEVELS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={s.joinOption}
                    aria-pressed={level === item.id}
                    onClick={() => {
                      setLevel(item.id);
                      setStep(1);
                    }}
                  >
                    <span aria-hidden="true">{item.emoji}</span>
                    <b>{item.label}</b>
                    <small>{item.plan}</small>
                  </button>
                ))}
              </div>
            </>
          )}
          {step === 1 && (
            <>
              <p className={s.joinPrompt}>How do you want to take part?</p>
              <div className={s.joinOptions}>
                {CHALLENGE_MODES.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={s.joinOption}
                    aria-pressed={mode === item.id}
                    onClick={() => {
                      setMode(item.id);
                      setStep(2);
                    }}
                  >
                    <span aria-hidden="true">{item.emoji}</span>
                    <b>
                      {item.label}
                      {item.recommended && <em className={s.recommended}>Recommended</em>}
                    </b>
                    <small>{item.hint}</small>
                  </button>
                ))}
              </div>
            </>
          )}
          {step === 2 && (
            <>
              <p className={s.joinPrompt}>
                {mode === 'app'
                  ? 'Pick a start day. A coach sends your plan and checks in that day.'
                  : 'Pick your kickoff. The studio confirms the exact time on WhatsApp.'}
              </p>
              <div className={s.dayRow} role="group" aria-label="Kickoff day">
                {days.map((value) => (
                  <button
                    key={value}
                    type="button"
                    className={s.dayChip}
                    aria-pressed={day === value}
                    onClick={() => setDay(value)}
                  >
                    {formatKickoffDay(value)}
                  </button>
                ))}
              </div>
              <div className={s.dayRow} role="group" aria-label="Time of day">
                {KICKOFF_SLOTS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={s.dayChip}
                    aria-pressed={slot === item.id}
                    onClick={() => setSlot(item.id)}
                  >
                    {slotLabel(item.id, zone, now)}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className={s.ctaPrimary}
                disabled={!day}
                onClick={() => setStep(3)}
              >
                Continue
              </button>
            </>
          )}
          {step === 3 && (
            <form
              className={s.joinForm}
              onSubmit={(event) => {
                event.preventDefault();
                setStep(4);
              }}
            >
              <label htmlFor={`${titleId}-name`}>Your name (optional)</label>
              <input
                id={`${titleId}-name`}
                value={name}
                maxLength={60}
                autoComplete="name"
                onChange={(event) => setName(event.target.value)}
                placeholder="So the coach knows who to expect"
              />
              <button type="submit" className={s.ctaPrimary}>
                Get my challenge pass
              </button>
            </form>
          )}
          {step === 4 && pass && (
            <>
              <div className={s.pass} aria-label="Your challenge pass">
                <div className={s.passTop}>
                  <span className={s.passBrand}>
                    <i />
                    <i />
                    <i />
                    <i />
                    <i />
                    Challenge pass
                  </span>
                  <span className={s.passCode}>{pass.code}</span>
                </div>
                <strong className={s.passTitle}>{challenge.title}</strong>
                <dl className={s.passGrid}>
                  <div>
                    <dt>Name</dt>
                    <dd>{name.trim() || 'Squad member'}</dd>
                  </div>
                  <div>
                    <dt>Level</dt>
                    <dd>{CHALLENGE_LEVELS.find((item) => item.id === level)!.label}</dd>
                  </div>
                  <div>
                    <dt>Kickoff</dt>
                    <dd>{formatKickoffDay(pass.day)}</dd>
                  </div>
                  <div>
                    <dt>Where</dt>
                    <dd>{pass.mode === 'studio' ? 'Saligramam studio' : 'Online'}</dd>
                  </div>
                </dl>
                <p className={s.passNote}>
                  Daily target: {challenge.dailyTarget || challenge.goal}
                </p>
              </div>
              <div className={s.passActions}>
                <a
                  className={s.ctaWhatsApp}
                  href={whatsappLink(passMessage(pass, zone, now))}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <WhatsAppGlyph size={18} /> Confirm on WhatsApp
                </a>
                {calendarHref && (
                  <a
                    className={s.ctaGhost}
                    href={calendarHref}
                    download={`geez-squad-${pass.code}.ics`}
                  >
                    <CalendarPlus size={17} aria-hidden="true" /> Add to calendar
                  </a>
                )}
                <a className={s.ctaGhost} href={phoneLink()}>
                  <Phone size={17} aria-hidden="true" /> {studioContact.phone}
                </a>
                <Link className={s.textLink} href="/login?mode=signup">
                  Create a free account to log progress{' '}
                  <ArrowUpRight size={15} aria-hidden="true" />
                </Link>
              </div>
            </>
          )}
        </div>
        {step > 0 && step < 4 && (
          <button type="button" className={s.textLink} onClick={() => setStep(step - 1)}>
            Back
          </button>
        )}
      </div>
    </div>
  );
}

export function ChallengeBoard({
  challenge,
  nextChallenge,
  achievers,
  achieversMonth,
  initialNow,
  location,
}: {
  challenge: MonthlyChallenge;
  nextChallenge: MonthlyChallenge | null;
  achievers: Achiever[];
  achieversMonth: string | null;
  initialNow: string;
  location: string;
}) {
  const [now, setNow] = useState(() => new Date(initialNow));
  const [joining, setJoining] = useState(false);
  const closeJoin = useCallback(() => setJoining(false), []);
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
        <dl className={s.challengeFacts}>
          <div>
            <dt>Goal</dt>
            <dd>{challenge.goal}</dd>
          </div>
          {challenge.dailyTarget && (
            <div>
              <dt>Every day</dt>
              <dd>{challenge.dailyTarget}</dd>
            </div>
          )}
        </dl>
        {challenge.drills.length > 0 && (
          <ul className={s.chips} aria-label="Drills">
            {challenge.drills.map((drill) => (
              <li key={drill}>{drill}</li>
            ))}
          </ul>
        )}
        <div className={s.challengeActions}>
          <button
            type="button"
            className={s.ctaLime}
            aria-haspopup="dialog"
            onClick={() => setJoining(true)}
          >
            Join the challenge <ArrowUpRight size={18} aria-hidden="true" />
          </button>
          <span className={s.challengeNote}>Free · no account needed · kickoff at the studio</span>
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
      {joining && <JoinFlow challenge={challenge} location={location} onClose={closeJoin} />}
    </div>
  );
}
