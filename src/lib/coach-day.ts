import { z } from 'zod';
import { addDays } from './studio-operations';
const id = z.string().trim().min(1).max(100);
const entry = {
  userId: id,
  title: z.string().trim().min(1).max(120),
  notes: z.string().trim().max(1600),
};
export const recordCommand = z.discriminatedUnion('action', [
  z.object({ ...entry, action: z.literal('note') }).strict(),
  z
    .object({
      ...entry,
      action: z.literal('task'),
      dueOn: z.iso.date(),
      priority: z.enum(['normal', 'high']),
    })
    .strict(),
  z.object({ action: z.literal('complete'), id, done: z.boolean() }).strict(),
  z.object({ action: z.literal('delete'), id }).strict(),
]);
export type CoachDay = {
  today: string;
  clients: {
    memberId: string;
    id: string;
    name: string;
    goal: string;
    plan: string | null;
    nutrition: 'private' | 'planned' | 'pending';
  }[];
  sessions: {
    id: string;
    startsAt: string;
    title: string;
    duration: number;
    status: string;
    participants: { id: string; name: string }[];
    plan: string | null;
  }[];
  records: {
    id: string;
    userId: string;
    kind: string;
    title: string;
    notes: string;
    priority: string;
    dueOn: string | null;
    completedAt: string | null;
    createdAt: string;
  }[];
};
export function studioRange(date: string, days: number) {
  const midnight = (d: string) => new Date(d + 'T00:00:00+05:30');
  return { gte: midnight(date), lt: midnight(addDays(date, days)) };
}
export function agendaStats(data: CoachDay, now: number) {
  const { clients, sessions, records, today } = data;
  return [
    ['Active clients', clients.length],
    ['Sessions', sessions.length],
    ['Completed', sessions.filter((s) => s.status === 'completed').length],
    [
      'Unstarted past end',
      sessions.filter(
        (s) => s.status === 'scheduled' && Date.parse(s.startsAt) + s.duration * 60000 <= now,
      ).length,
    ],
    ['No workout plan', clients.filter((c) => !c.plan).length],
    ['Shared journals without plan', clients.filter((c) => c.nutrition === 'pending').length],
    ['Follow-ups due', records.filter((r) => !r.completedAt && r.dueOn && r.dueOn <= today).length],
  ] as const;
}
