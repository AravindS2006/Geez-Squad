'use client';
/**
 * My profile (trainee): who you are at Geez Squad and how you are moving. A hero with your
 * streak, front-desk check-in with the studio's daily code, your numbers, a calendar of studio
 * visits, floor sessions, workouts and check-ins, your Geez mobility score as a radar, and
 * the floor sessions your coach logged.
 */
import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Flame, KeyRound, MapPin, UserRound } from 'lucide-react';
import { fetchJson } from '@/lib/client';
import {
  MOBILITY_TESTS,
  activeStreak,
  calendarDays,
  floorTotals,
  mobilityBand,
  mobilityFocus,
  studioDay,
  type CalendarDay,
  type CalendarKind,
  type FloorExercise,
  type MobilityScores,
} from '@/lib/studio-floor';
import type { WorkspaceData } from '@/lib/types';
import { MobilityComparison } from './mobility-comparison';
import { compareMobility } from '@/lib/mobility-comparison';
import { ActivityCalendar } from './activity-calendar';
import { useToast } from './primitives/toast';
import s from './trainee-profile.module.css';

type Profile = {
  today: string;
  studio: { id: string; name: string } | null;
  isMember: boolean;
  joinedOn: string | null;
  coachName: string | null;
  checkedInToday: boolean;
  days: CalendarDay[];
  streak: number;
  visitsThisMonth: number;
  totalVisits: number;
  sessions: {
    id: string;
    date: string;
    focus: string;
    energy: number | null;
    note: string;
    coachName: string;
    exercises: FloorExercise[];
    totals: { sets: number; reps: number; volume: number };
  }[];
  assessments: {
    id: string;
    assessedOn: string;
    total: number;
    note: string;
    scores: MobilityScores | null;
  }[];
};

const ENERGY = ['😮‍💨', '😐', '🙂', '💪', '🔥'];

function shift(day: string, delta: number) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

/** Illustrative profile for the sample studio. */
function demoProfile(workspace: WorkspaceData): Profile {
  const today = studioDay(new Date());
  const pattern = [
    0, 1, 2, 4, 5, 7, 8, 9, 11, 12, 14, 15, 16, 18, 21, 22, 23, 25, 28, 29, 30, 32, 35, 36,
  ];
  const events: { date: string; kind: CalendarKind }[] = pattern.flatMap((offset, index) => [
    { date: shift(today, -offset), kind: 'visit' as const },
    ...(index % 3 === 0 ? [{ date: shift(today, -offset), kind: 'session' as const }] : []),
    ...(index % 2 === 0 ? [{ date: shift(today, -offset), kind: 'checkin' as const }] : []),
    ...(index % 4 === 1 ? [{ date: shift(today, -offset - 1), kind: 'workout' as const }] : []),
  ]);
  events.push(
    { date: shift(today, -2), kind: 'assessment' },
    { date: shift(today, -30), kind: 'assessment' },
  );
  const days = calendarDays(events);
  const exercises: FloorExercise[] = [
    {
      exercise: 'worldsgreatest',
      name: 'World’s greatest stretch',
      sets: [{ reps: 6, loadKg: null, seconds: null }],
    },
    {
      exercise: 'gobletsquat',
      name: 'Goblet squat',
      sets: [
        { reps: 10, loadKg: 16, seconds: null },
        { reps: 10, loadKg: 20, seconds: null },
        { reps: 8, loadKg: 20, seconds: null },
      ],
    },
    {
      exercise: 'pushup',
      name: 'Push-up',
      sets: [
        { reps: 12, loadKg: null, seconds: null },
        { reps: 10, loadKg: null, seconds: null },
      ],
    },
  ];
  return {
    today,
    studio: workspace.studio,
    isMember: true,
    joinedOn: shift(today, -120),
    coachName: 'Peter Pradeep',
    checkedInToday: true,
    days,
    streak: activeStreak(
      days.map((day) => day.date),
      today,
    ),
    visitsThisMonth: pattern.filter(
      (offset) => shift(today, -offset).slice(0, 7) === today.slice(0, 7),
    ).length,
    totalVisits: pattern.length,
    sessions: [0, 9, 18].map((offset, index) => ({
      id: `demo-${index}`,
      date: shift(today, -offset),
      focus: index === 1 ? 'Mobility' : 'Strength',
      energy: 4 - index,
      note: index === 0 ? 'Depth is improving. Keep the heels down on the last reps.' : '',
      coachName: 'Peter Pradeep',
      exercises,
      totals: floorTotals(exercises),
    })),
    assessments: [
      {
        id: 'a2',
        assessedOn: shift(today, -2),
        total: 72,
        note: '',
        scores: {
          deepSquat: 2,
          toeTouch: 3,
          shoulderReach: 2,
          hipSwitch: 2,
          ankleWall: 2,
          thoracic: 2,
        },
      },
      {
        id: 'a1',
        assessedOn: shift(today, -30),
        total: 50,
        note: '',
        scores: {
          deepSquat: 1,
          toeTouch: 2,
          shoulderReach: 2,
          hipSwitch: 1,
          ankleWall: 1,
          thoracic: 2,
        },
      },
    ],
  };
}

function Radar({ latest, previous }: { latest: MobilityScores; previous: MobilityScores | null }) {
  const size = 240;
  const center = size / 2;
  const radius = 84;
  const point = (index: number, value: number) => {
    const angle = (Math.PI * 2 * index) / MOBILITY_TESTS.length - Math.PI / 2;
    const r = (radius * value) / 3;
    return [center + Math.cos(angle) * r, center + Math.sin(angle) * r] as const;
  };
  const polygon = (scores: MobilityScores) =>
    MOBILITY_TESTS.map((test, index) => point(index, scores[test.id]).join(',')).join(' ');
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      className={s.radar}
      role="img"
      aria-label="Mobility by area"
    >
      {[1, 2, 3].map((ring) => (
        <polygon
          key={ring}
          className={s.radarRing}
          points={MOBILITY_TESTS.map((_, index) => point(index, ring).join(',')).join(' ')}
        />
      ))}
      {MOBILITY_TESTS.map((test, index) => {
        const [x, y] = point(index, 3.75);
        const [lx, ly] = point(index, 3);
        return (
          <g key={test.id}>
            <line x1={center} y1={center} x2={lx} y2={ly} className={s.radarAxis} />
            <text
              x={x}
              y={y}
              textAnchor="middle"
              dominantBaseline="middle"
              className={s.radarLabel}
            >
              {test.name
                .replace('Thoracic rotation', 'Upper back')
                .replace('90/90 hip switch', 'Hips')}
            </text>
          </g>
        );
      })}
      {previous && <polygon points={polygon(previous)} className={s.radarPrevious} />}
      <polygon points={polygon(latest)} className={s.radarLatest} />
    </svg>
  );
}

export function TraineeProfile({ workspace }: { workspace: WorkspaceData }) {
  const demo = workspace.demo;
  const [profile, setProfile] = useState<Profile | null>(() =>
    demo ? demoProfile(workspace) : null,
  );
  const [error, setError] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const load = useCallback(async () => {
    if (demo) return;
    try {
      setProfile(await fetchJson<Profile>('/api/my-studio'));
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Your profile could not be loaded.');
    }
  }, [demo]);
  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    return () => clearTimeout(first);
  }, [load]);
  async function checkIn(event: React.FormEvent) {
    event.preventDefault();
    if (!/^\d{4}$/.test(code)) return;
    setBusy(true);
    try {
      if (!demo)
        await fetchJson('/api/my-studio', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code }),
        });
      toast.show('Visit recorded. Have a great session! 💪', 'success');
      setCode('');
      await load();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Your visit could not be recorded.', 'error');
    } finally {
      setBusy(false);
    }
  }
  const comparison = compareMobility(profile?.assessments ?? []);
  const { latest, previous } = comparison ?? {};
  const band = latest ? mobilityBand(latest.total) : null;
  const memberSince = profile?.joinedOn
    ? new Intl.DateTimeFormat(undefined, {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(new Date(`${profile.joinedOn}T12:00:00Z`))
    : null;
  const user = workspace.user;
  const initials = user.name
    .split(/\s+/)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  const workouts = workspace.workoutSets.filter((set) => set.userId === user.id).length;
  return (
    <div className={s.profile}>
      <section className={s.hero} aria-labelledby="profile-name">
        <div className={s.avatarWrap} aria-hidden="true">
          <span className={s.avatar}>{initials || <UserRound size={36} />}</span>
          <span className={s.orbit}>
            <i />
            <i />
            <i />
            <i />
            <i />
          </span>
        </div>
        <div className={s.heroText}>
          <span className={s.eyebrow}>Geez Squad member</span>
          <h1 id="profile-name">{user.name}</h1>
          <p>{user.goal}</p>
          <ul className={s.meta}>
            {profile?.studio && (
              <li>
                <MapPin size={14} aria-hidden="true" /> {profile.studio.name}
              </li>
            )}
            {profile?.coachName && <li>Coach · {profile.coachName}</li>}
            {memberSince && <li>Member since {memberSince}</li>}
          </ul>
        </div>
        <div className={s.streak} aria-label={`${profile?.streak ?? 0} day streak`}>
          <Flame size={26} aria-hidden="true" />
          <b>{profile?.streak ?? 0}</b>
          <small>day streak</small>
        </div>
      </section>

      {error && (
        <p className="inline-error" role="alert">
          {error}
        </p>
      )}

      {profile?.isMember && (
        <section className={s.checkIn} aria-labelledby="check-in-title">
          {profile.checkedInToday ? (
            <p className={s.checkedIn}>
              <CheckCircle2 size={22} aria-hidden="true" />
              <span>
                <strong id="check-in-title">Studio visit recorded today</strong>
                <small>It is on your calendar. Enjoy the session.</small>
              </span>
            </p>
          ) : (
            <form onSubmit={checkIn} className={s.checkInForm}>
              <KeyRound size={22} aria-hidden="true" />
              <div>
                <strong id="check-in-title">At the studio? Record your visit</strong>
                <small>Type the 4-digit code shown at the front desk.</small>
              </div>
              <label className={s.visuallyHidden} htmlFor="studio-code">
                Front-desk code
              </label>
              <input
                id="studio-code"
                className={s.codeInput}
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="\d{4}"
                maxLength={4}
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="0000"
              />
              <button type="submit" className="button dark" disabled={busy || code.length !== 4}>
                Record visit
              </button>
            </form>
          )}
        </section>
      )}

      <ul className={s.stats} aria-label="Your numbers">
        <li>
          <b>{profile?.visitsThisMonth ?? '–'}</b>
          <span>Studio visits this month</span>
        </li>
        <li>
          <b>{profile?.sessions.length ?? '–'}</b>
          <span>Coach-logged sessions</span>
        </li>
        <li>
          <b>{workouts}</b>
          <span>App workout sets</span>
        </li>
        <li data-tone={band?.tone}>
          <b>{latest ? latest.total : '–'}</b>
          <span>{band ? `Mobility · ${band.label}` : 'Mobility score'}</span>
        </li>
      </ul>

      {profile && <ActivityCalendar days={profile.days} today={profile.today} />}

      <div className={s.columns}>
        <section className={s.card} aria-labelledby="mobility-title">
          <h2 id="mobility-title">Geez mobility</h2>
          {latest?.scores ? (
            <>
              <Radar latest={latest.scores} previous={previous?.scores ?? null} />
              <p className={s.legend}>
                <span className={s.legendLatest} /> {latest.assessedOn}
                {previous && (
                  <>
                    <span className={s.legendPrevious} /> {previous.assessedOn} (
                    {latest.total - previous.total >= 0 ? '+' : ''}
                    {latest.total - previous.total})
                  </>
                )}
              </p>
              <MobilityComparison comparison={comparison} />
              {!comparison?.painful.length && mobilityFocus(latest.scores).length > 0 && (
                <p className={s.focus}>
                  Focus next:{' '}
                  {mobilityFocus(latest.scores)
                    .map((test) => test.area.toLowerCase())
                    .join(' and ')}
                </p>
              )}
            </>
          ) : (
            <p className={s.empty}>
              Your coach scores six mobility tests at the studio. Your radar appears here after the
              first screen.
            </p>
          )}
        </section>
        <section className={s.card} aria-labelledby="sessions-title">
          <h2 id="sessions-title">Studio sessions</h2>
          {profile?.sessions.length ? (
            <ol className={s.timeline}>
              {profile.sessions.slice(0, 8).map((session) => (
                <li key={session.id}>
                  <span className={s.timelineDot} aria-hidden="true" />
                  <div>
                    <strong>
                      {session.focus || 'Session'} · {session.date}
                    </strong>
                    <small>
                      {session.coachName} · {session.totals.sets} sets · {session.totals.reps} reps
                      {session.totals.volume ? ` · ${session.totals.volume} kg` : ''}
                      {session.energy ? ` · ${ENERGY[session.energy - 1]}` : ''}
                    </small>
                    <p>{session.exercises.map((exercise) => exercise.name).join(' · ')}</p>
                    {session.note && <blockquote>{session.note}</blockquote>}
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className={s.empty}>
              When your coach logs a session on the studio floor, it appears here with every set.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
