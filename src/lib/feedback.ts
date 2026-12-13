import { z } from 'zod';

export const dimensions = {
  coachRating: 'Rate your coach',
  communicationRating: 'Communication',
  explanationRating: 'Exercise explanation',
  personalAttentionRating: 'Personal attention',
  motivationRating: 'Motivation and encouragement',
  workoutRating: 'Workout plan effectiveness',
  progressRating: 'Progress tracking',
};
export const positives = [
  'Friendly and supportive',
  'Explains exercises clearly',
  'Motivates me',
  'Corrects my exercise form',
  'Provides personal attention',
  'Tracks my progress',
] as const;
export const improvements = [
  'More personal attention',
  'Better workout planning',
  'More motivation',
  'Better communication',
  'More flexibility in timings',
  'More exercise variety',
] as const;
export const satisfaction = ['Not satisfied', 'Neutral', 'Satisfied', 'Very satisfied'];
export const editWindow = 86400000;
const stars = z.number().int().min(1).max(5);
const survey = z.object({
  coachRating: stars,
  communicationRating: stars,
  explanationRating: stars,
  personalAttentionRating: stars,
  motivationRating: stars,
  workoutRating: stars,
  progressRating: stars,
  overallRating: z.number().int().min(1).max(4),
  recommendCoach: z.boolean().nullable(),
  comments: z.string().trim().max(2000),
  anonymous: z.boolean(),
  positive: z.array(z.enum(positives)).max(6),
  improve: z.array(z.enum(improvements)).max(6),
});
export const feedbackCommand = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('submit'),
    sessionId: z.string().min(1).max(180),
    editId: z.uuid().optional(),
    answers: survey,
  }),
  z.object({
    action: z.literal('reply'),
    id: z.uuid(),
    response: z.string().trim().min(1).max(1000),
  }),
]);
export type Answers = z.infer<typeof survey>;
export type Command = z.infer<typeof feedbackCommand>;
export type Review = Answers & {
  id: string;
  coach: string;
  coachId: string;
  client: string;
  clientId: string;
  date: string;
  reply: string;
  editable: boolean;
  canReply: boolean;
  sessionId: string;
};
export type Visit = {
  id: string;
  coachId: string;
  clientId: string;
  date: string;
  attended: boolean;
  title: string;
  coach: string;
};
export type Feed = { reviews: Review[]; sessions: Visit[]; visits: Visit[]; mine: Review[] };

export function outcomes(visits: Visit[]) {
  const attended = visits.filter((v) => v.attended);
  const days = new Map<string, Set<string>>();
  for (const v of attended) {
    const set = days.get(v.clientId) ?? new Set<string>();
    set.add(v.date);
    days.set(v.clientId, set);
  }
  return {
    attendance: visits.length ? attended.length / visits.length : null,
    retention: days.size ? [...days.values()].filter((d) => d.size > 1).length / days.size : null,
  };
}
