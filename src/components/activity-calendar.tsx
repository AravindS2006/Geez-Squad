'use client';
/**
 * Month calendar of studio activity: studio visits (front-desk check-ins and floor sessions),
 * daily journal check-ins, app workouts and mobility screens, one coloured dot each. Days
 * with more activity glow brighter. Arrow buttons move between months; choosing a day lists
 * what happened that day.
 */
import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { CalendarDay, CalendarKind } from '@/lib/studio-floor';
import s from './activity-calendar.module.css';

export const CALENDAR_LABELS: Record<CalendarKind, string> = {
  visit: 'Studio visit',
  session: 'Floor session',
  checkin: 'Daily check-in',
  workout: 'App workout',
  assessment: 'Mobility screen',
};
const ORDER: CalendarKind[] = ['visit', 'session', 'workout', 'checkin', 'assessment'];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function monthGrid(month: string) {
  const [year, value] = month.split('-').map(Number);
  const first = new Date(Date.UTC(year, value - 1, 1));
  const days = new Date(Date.UTC(year, value, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7;
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let day = 1; day <= days; day += 1) cells.push(`${month}-${String(day).padStart(2, '0')}`);
  while (cells.length % 7) cells.push(null);
  return cells;
}

function shiftMonth(month: string, delta: number) {
  const [year, value] = month.split('-').map(Number);
  const date = new Date(Date.UTC(year, value - 1 + delta, 1));
  return date.toISOString().slice(0, 7);
}

const monthLabel = (month: string) =>
  new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${month}-01T12:00:00Z`),
  );
const dayLabel = (date: string) =>
  new Intl.DateTimeFormat(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${date}T12:00:00Z`));

export function ActivityCalendar({
  days,
  today,
  title = 'Your calendar',
  kinds = ORDER,
}: {
  days: CalendarDay[];
  today: string;
  title?: string;
  kinds?: CalendarKind[];
}) {
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selected, setSelected] = useState<string | null>(today);
  const byDate = useMemo(() => new Map(days.map((day) => [day.date, day.kinds])), [days]);
  const cells = monthGrid(month);
  const monthDays = days.filter((day) => day.date.startsWith(month));
  const counts = Object.fromEntries(
    kinds.map((kind) => [kind, monthDays.filter((day) => day.kinds.includes(kind)).length]),
  ) as Record<CalendarKind, number>;
  const selectedKinds = selected ? (byDate.get(selected) ?? []) : [];
  const earliest = shiftMonth(today.slice(0, 7), -6);
  return (
    <section className={s.calendar} aria-label={title}>
      <header className={s.head}>
        <div>
          <h2>{title}</h2>
          <p>{monthLabel(month)}</p>
        </div>
        <div className={s.nav}>
          <button
            type="button"
            className="icon-button"
            aria-label="Previous month"
            disabled={month <= earliest}
            onClick={() => setMonth((value) => shiftMonth(value, -1))}
          >
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="Next month"
            disabled={month >= today.slice(0, 7)}
            onClick={() => setMonth((value) => shiftMonth(value, 1))}
          >
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      </header>
      <ul className={s.legend} aria-label={`This month in ${monthLabel(month)}`}>
        {kinds.map((kind) => (
          <li key={kind} data-kind={kind}>
            <i aria-hidden="true" />
            {CALENDAR_LABELS[kind]} <b>{counts[kind]}</b>
          </li>
        ))}
      </ul>
      <div className={s.grid} role="grid" aria-label={monthLabel(month)}>
        <div className={s.row} role="row">
          {WEEKDAYS.map((day) => (
            <span key={day} className={s.weekday} role="columnheader">
              {day}
            </span>
          ))}
        </div>
        {Array.from({ length: cells.length / 7 }, (_, week) => (
          <div className={s.row} role="row" key={week}>
            {cells.slice(week * 7, week * 7 + 7).map((date, index) => {
              if (!date) return <span key={`blank-${index}`} role="gridcell" className={s.blank} />;
              const active = (byDate.get(date) ?? []).filter((kind) => kinds.includes(kind));
              const future = date > today;
              return (
                <span role="gridcell" key={date}>
                  <button
                    type="button"
                    className={s.day}
                    data-level={Math.min(active.length, 3)}
                    data-today={date === today || undefined}
                    aria-pressed={selected === date}
                    disabled={future}
                    aria-label={`${dayLabel(date)}${active.length ? `: ${active.map((kind) => CALENDAR_LABELS[kind]).join(', ')}` : ', no activity'}`}
                    onClick={() => setSelected(date)}
                  >
                    <span>{Number(date.slice(8))}</span>
                    <span className={s.dots} aria-hidden="true">
                      {ORDER.filter((kind) => active.includes(kind)).map((kind) => (
                        <i key={kind} data-kind={kind} />
                      ))}
                    </span>
                  </button>
                </span>
              );
            })}
          </div>
        ))}
      </div>
      {selected && (
        <p className={s.detail} role="status">
          <strong>{dayLabel(selected)}</strong>
          {selectedKinds.length
            ? selectedKinds
                .filter((kind) => kinds.includes(kind))
                .map((kind) => CALENDAR_LABELS[kind])
                .join(' · ')
            : selected === today
              ? 'Nothing yet today. Your next visit starts the streak.'
              : 'Rest day.'}
        </p>
      )}
    </section>
  );
}
