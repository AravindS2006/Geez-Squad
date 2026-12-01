import { describe, expect, it } from 'vitest';
import {
  dueReminder,
  sessionReminderEmail,
  sessionTimeLabel,
  type ReminderKind,
} from '@/lib/session-reminders';

const start = new Date('2026-12-03T13:00:00Z'); // 6:30 pm IST
const before = (minutes: number) => new Date(start.getTime() - minutes * 60_000);
const none: ReminderKind[] = [];

describe('dueReminder', () => {
  it('confirms a booking made days ahead, then reminds the day before and the hour before', () => {
    expect(dueReminder(start, before(3 * 24 * 60), none)).toBe('booked');
    expect(dueReminder(start, before(3 * 24 * 60), ['booked'])).toBeNull();
    expect(dueReminder(start, before(20 * 60), ['booked'])).toBe('day');
    expect(dueReminder(start, before(20 * 60), ['booked', 'day'])).toBeNull();
    expect(dueReminder(start, before(70), ['booked', 'day'])).toBe('hour');
    expect(dueReminder(start, before(70), ['booked', 'day', 'hour'])).toBeNull();
  });
  it('sends only the most urgent email for a late booking', () => {
    expect(dueReminder(start, before(10 * 60), none)).toBe('day');
    expect(dueReminder(start, before(30), none)).toBe('hour');
    // An hour reminder already out: no day reminder after it.
    expect(dueReminder(start, before(23 * 60), ['hour'])).toBeNull();
  });
  it('sends nothing once the session started or when it is too far ahead', () => {
    expect(dueReminder(start, start, none)).toBeNull();
    expect(dueReminder(start, before(-5), none)).toBeNull();
    expect(dueReminder(start, before(30 * 24 * 60), none)).toBeNull();
  });
});

describe('sessionReminderEmail', () => {
  const base = {
    traineeName: 'Asha Kumar',
    title: 'Mobility flow',
    startsAt: start,
    durationMinutes: 45,
    coachName: 'Jeeva',
    studioName: 'Geez Squad <Saligramam>',
    appUrl: 'https://app.example.test',
  };
  it('names the session, time in IST and coach, and links to Live sessions', () => {
    expect(sessionTimeLabel(start, 45)).toMatch(/Thursday, 3 December · 6:30 pm – 7:15 pm IST/i);
    const email = sessionReminderEmail({ ...base, kind: 'day' });
    expect(email.subject).toMatch(/^Tomorrow: Mobility flow, Thursday/);
    expect(email.text).toContain('Hi Asha,');
    expect(email.text).toContain('with coach Jeeva');
    expect(email.text).toContain('https://app.example.test/app?view=sessions');
  });
  it('escapes studio names in the HTML and words each kind differently', () => {
    const booked = sessionReminderEmail({ ...base, kind: 'booked' });
    const hour = sessionReminderEmail({ ...base, kind: 'hour' });
    expect(booked.html).toContain('Geez Squad &lt;Saligramam&gt;');
    expect(booked.html).not.toContain('<Saligramam>');
    expect(booked.subject).toMatch(/^Booked:/);
    expect(hour.subject).toBe('Starting soon: Mobility flow');
    expect(sessionReminderEmail({ ...base, kind: 'hour', traineeName: null }).text).toContain(
      'Hi there,',
    );
  });
});
