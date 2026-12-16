/**
 * Community feed, challenges and direct messages: shared types and request schemas.
 * Client-safe; authorization lives in community-access.ts.
 */
import { z } from 'zod';

export const POST_KINDS = ['win', 'progress', 'question', 'challenge', 'announcement'] as const;
export type PostKind = (typeof POST_KINDS)[number];
export const REACTIONS = ['fire', 'strong', 'clap'] as const;
export type Reaction = (typeof REACTIONS)[number];
export const REACTION_EMOJI: Record<Reaction, string> = { fire: '🔥', strong: '💪', clap: '👏' };
export const POST_KIND_LABEL: Record<PostKind, string> = {
  win: 'Win',
  progress: 'Progress',
  question: 'Question',
  challenge: 'Challenge',
  announcement: 'Announcement',
};
export const CHALLENGE_UNITS = ['reps', 'minutes', 'sessions', 'days', 'steps', 'lengths'] as const;

const id = z.string().min(1).max(100);
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => !Number.isNaN(Date.parse(value)), 'Choose a valid date.');
const text = (max: number) => z.string().trim().min(1).max(max);

export const communityCommandSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('post'), kind: z.enum(POST_KINDS), text: text(1000) }),
  z.object({ action: z.literal('react'), postId: id, emoji: z.enum(REACTIONS) }),
  z.object({ action: z.literal('comment'), postId: id, text: text(500) }),
  z.object({ action: z.literal('deletePost'), id }),
  z.object({ action: z.literal('deleteComment'), id }),
  z.object({ action: z.literal('pin'), id, pinned: z.boolean() }),
  z
    .object({
      action: z.literal('createChallenge'),
      title: text(80),
      description: z.string().trim().max(400).default(''),
      unit: z.enum(CHALLENGE_UNITS),
      goal: z.number().int().min(1).max(1000000),
      startsOn: day,
      endsOn: day,
    })
    .refine((c) => c.endsOn >= c.startsOn, { message: 'The challenge must end after it starts.' }),
  z.object({ action: z.literal('deleteChallenge'), id }),
  z.object({
    action: z.literal('logChallenge'),
    challengeId: id,
    amount: z.number().int().min(1).max(10000),
  }),
]);
export type CommunityCommand = z.infer<typeof communityCommandSchema>;

export const messageSendSchema = z.object({ recipientId: id, text: text(2000) });

export type CommunityPostView = {
  id: string;
  kind: PostKind;
  text: string;
  pinned: boolean;
  createdAt: string;
  author: { id: string; name: string; staff: boolean };
  reactions: Record<Reaction, number>;
  mine: Reaction[];
  comments: { id: string; text: string; createdAt: string; author: { id: string; name: string } }[];
  commentCount: number;
  canDelete: boolean;
};

export type ChallengeView = {
  id: string;
  title: string;
  description: string;
  unit: string;
  goal: number;
  startsOn: string;
  endsOn: string;
  myTotal: number;
  participants: number;
  leaders: { userId: string; name: string; total: number }[];
};

export type CommunityFeed = {
  studioName: string;
  canModerate: boolean;
  me: string;
  posts: CommunityPostView[];
  challenges: ChallengeView[];
};

export type ContactView = {
  id: string;
  name: string;
  role: 'admin' | 'coach' | 'trainee';
  label: string;
  unread: number;
  last: { text: string; createdAt: string; mine: boolean } | null;
};

export type MessageView = {
  voice?: boolean;
  localAudio?: string;
  id: string;
  text: string;
  createdAt: string;
  mine: boolean;
  readAt: string | null;
};

/** Relative "time ago" label used by the feed and chat. */
export function timeAgo(iso: string, now = Date.now()) {
  const seconds = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (seconds < 45) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d`;
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

/** Leaderboard: totals per user, highest first, ties by earliest to reach it. */
export function leaderboard(
  logs: { userId: string; amount: number; createdAt: string | Date }[],
  names: Map<string, string>,
  limit = 5,
) {
  const totals = new Map<string, { total: number; reachedAt: number }>();
  for (const log of [...logs].sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt))) {
    const entry = totals.get(log.userId) ?? { total: 0, reachedAt: 0 };
    entry.total += log.amount;
    entry.reachedAt = +new Date(log.createdAt);
    totals.set(log.userId, entry);
  }
  return [...totals.entries()]
    .sort((a, b) => b[1].total - a[1].total || a[1].reachedAt - b[1].reachedAt)
    .slice(0, limit)
    .map(([userId, entry]) => ({
      userId,
      name: names.get(userId) ?? 'Squad member',
      total: entry.total,
    }));
}
