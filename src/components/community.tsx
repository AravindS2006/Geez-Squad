'use client';
/**
 * Studio community: a wins feed with reactions and comments, plus challenges with
 * self-logged progress and a live leaderboard. Coaches and admins pin posts, post
 * announcements and run challenges. The sample workspace uses an in-memory feed.
 */
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Pin, Send, Trash2, Trophy, Plus, MessageSquare } from 'lucide-react';
import type { WorkspaceData } from '@/lib/types';
import {
  CHALLENGE_UNITS,
  POST_KIND_LABEL,
  REACTION_EMOJI,
  REACTIONS,
  timeAgo,
  type ChallengeView,
  type CommunityCommand,
  type CommunityFeed,
  type CommunityPostView,
  type PostKind,
} from '@/lib/community';
import { monthlyChallenges } from '@/lib/landing-content';
import { fetchJson } from '@/lib/client';
import { PageHeading } from './ui';
import s from './community.module.css';

const noopSubscribe = () => () => {};

const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

function sampleFeed(workspace: WorkspaceData): CommunityFeed {
  const now = Date.now();
  const iso = (minutes: number) => new Date(now - minutes * 60000).toISOString();
  const people = workspace.clients.slice(0, 3);
  const month = new Date().getMonth();
  const now0 = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const today = `${now0.getFullYear()}-${pad(month + 1)}-${pad(now0.getDate())}`;
  const end = `${now0.getFullYear()}-${pad(month + 1)}-${pad(new Date(now0.getFullYear(), month + 1, 0).getDate())}`;
  const post = (
    id: string,
    kind: PostKind,
    text: string,
    author: { id: string; name: string; staff: boolean },
    minutes: number,
    fire: number,
  ): CommunityPostView => ({
    id,
    kind,
    text,
    pinned: id === 'p1',
    createdAt: iso(minutes),
    author,
    reactions: { fire, strong: Math.round(fire / 2), clap: Math.round(fire / 3) },
    mine: [],
    comments: [],
    commentCount: 0,
    canDelete: true,
  });
  return {
    studioName: workspace.studio?.name ?? 'Geez Squad',
    canModerate: !!(workspace.permissions?.coach ?? workspace.user.role === 'coach'),
    me: workspace.user.id,
    posts: [
      post(
        'p1',
        'announcement',
        `${monthlyChallenges[month].title} starts today! ${monthlyChallenges[month].dailyTarget}. Log your progress in the challenge card →`,
        { id: workspace.user.id, name: workspace.user.name, staff: true },
        30,
        24,
      ),
      post(
        'p2',
        'win',
        'Finally did 10 duck-walk lengths without stopping! 🦆',
        { id: people[0]?.id ?? 'a', name: people[0]?.name ?? 'Squad member', staff: false },
        95,
        41,
      ),
      post(
        'p3',
        'question',
        'Any tips for tight ankles in the deep squat hold?',
        { id: people[1]?.id ?? 'b', name: people[1]?.name ?? 'Squad member', staff: false },
        240,
        9,
      ),
      post(
        'p4',
        'progress',
        'Down 4 kg this month and my knees feel better than ever.',
        { id: people[2]?.id ?? 'c', name: people[2]?.name ?? 'Squad member', staff: false },
        1500,
        57,
      ),
    ],
    challenges: [
      {
        id: 'c1',
        title: monthlyChallenges[month].title,
        description: monthlyChallenges[month].goal,
        unit: 'sessions',
        goal: 20,
        startsOn: today,
        endsOn: end,
        myTotal: 6,
        participants: people.length + 1,
        leaders: people.map((p, i) => ({ userId: p.id, name: p.name, total: 14 - i * 3 })),
      },
    ],
  };
}

export function Community({ workspace }: { workspace: WorkspaceData }) {
  const [feed, setFeed] = useState<CommunityFeed | null>(null);
  const [error, setError] = useState('');
  const [kind, setKind] = useState<PostKind>('win');
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [replies, setReplies] = useState<Record<string, string>>({});
  const [creating, setCreating] = useState(false);
  // The sample workspace shows an in-memory feed once hydrated (it depends on the clock).
  const hydrated = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
  const demoFeed = useMemo(
    () => (workspace.demo && hydrated ? sampleFeed(workspace) : null),
    [workspace, hydrated],
  );
  const shown = feed ?? demoFeed;
  const load = useCallback(async () => {
    if (workspace.demo) return;
    try {
      setFeed(await fetchJson<CommunityFeed>('/api/community'));
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The community is unavailable right now.');
    }
  }, [workspace]);
  useEffect(() => {
    if (workspace.demo) return;
    const tick = () => {
      if (!document.hidden) void load();
    };
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 20000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load, workspace.demo]);

  async function command(body: CommunityCommand, optimistic?: (f: CommunityFeed) => CommunityFeed) {
    if (optimistic)
      setFeed((f) => {
        const current = f ?? demoFeed;
        return current ? optimistic(current) : f;
      });
    if (workspace.demo) return;
    setBusy(true);
    try {
      await fetchJson('/api/community', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Please retry.');
      await load();
    } finally {
      setBusy(false);
    }
  }

  const coachTools = shown?.canModerate ?? false;
  const kinds = (Object.keys(POST_KIND_LABEL) as PostKind[]).filter(
    (k) => k !== 'announcement' || coachTools,
  );
  return (
    <>
      <PageHeading
        eyebrow="THE SQUAD"
        title="Community"
        text="Share wins, cheer each other on and take on this month’s challenge together."
      />
      {error && (
        <p className="inline-error" role="alert">
          {error}
        </p>
      )}
      <div className={s.grid}>
        <section aria-label="Community feed">
          <form
            className={s.composer}
            onSubmit={(event) => {
              event.preventDefault();
              const text = draft.trim();
              if (!text) return;
              setDraft('');
              void command({ action: 'post', kind, text }, (f) => ({
                ...f,
                posts: [
                  {
                    id: `local-${Date.now()}`,
                    kind,
                    text,
                    pinned: false,
                    createdAt: new Date().toISOString(),
                    author: { id: workspace.user.id, name: workspace.user.name, staff: coachTools },
                    reactions: { fire: 0, strong: 0, clap: 0 },
                    mine: [],
                    comments: [],
                    commentCount: 0,
                    canDelete: true,
                  },
                  ...f.posts,
                ],
              }));
            }}
          >
            <div className={s.kinds} role="group" aria-label="Post type">
              {kinds.map((k) => (
                <button
                  key={k}
                  type="button"
                  className={s.kind}
                  aria-pressed={kind === k}
                  onClick={() => setKind(k)}
                >
                  {POST_KIND_LABEL[k]}
                </button>
              ))}
            </div>
            <label className="sr-only" htmlFor="community-draft">
              Share with the squad
            </label>
            <textarea
              id="community-draft"
              value={draft}
              maxLength={1000}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={
                kind === 'question'
                  ? 'Ask the squad or your coach…'
                  : kind === 'progress'
                    ? 'Share how your training is going…'
                    : 'Share a win, big or small…'
              }
            />
            <div className={s.composerFoot}>
              <span>{draft.length}/1000 · visible to your studio only</span>
              <button className="button dark" disabled={busy || !draft.trim()}>
                <Send size={16} /> Post
              </button>
            </div>
          </form>
          <div className={s.feed}>
            {!shown && !error && <p className={s.empty}>Loading the feed…</p>}
            {shown && !shown.posts.length && (
              <p className={s.empty}>Be the first to share a win with the squad.</p>
            )}
            {shown?.posts.map((post) => (
              <article key={post.id} className={s.post} data-pinned={post.pinned}>
                <span className={s.avatar} data-staff={post.author.staff} aria-hidden="true">
                  {initials(post.author.name)}
                </span>
                <div>
                  <div className={s.meta}>
                    <strong>{post.author.name}</strong>
                    {post.author.staff && <span className={s.staffBadge}>Coach</span>}
                    <span className={s.tag} data-kind={post.kind}>
                      {POST_KIND_LABEL[post.kind]}
                    </span>
                    {post.pinned && (
                      <span className={s.staffBadge}>
                        <Pin size={11} aria-hidden="true" /> Pinned
                      </span>
                    )}
                    <time dateTime={post.createdAt}>{timeAgo(post.createdAt)}</time>
                  </div>
                  <p className={s.text}>{post.text}</p>
                  <div className={s.actions}>
                    {REACTIONS.map((r) => {
                      const mine = post.mine.includes(r);
                      return (
                        <button
                          key={r}
                          type="button"
                          className={s.react}
                          aria-pressed={mine}
                          aria-label={`${REACTION_EMOJI[r]} ${post.reactions[r]}${mine ? ', you reacted' : ''}`}
                          onClick={() =>
                            void command({ action: 'react', postId: post.id, emoji: r }, (f) => ({
                              ...f,
                              posts: f.posts.map((p) =>
                                p.id === post.id
                                  ? {
                                      ...p,
                                      mine: mine ? p.mine.filter((m) => m !== r) : [...p.mine, r],
                                      reactions: {
                                        ...p.reactions,
                                        [r]: p.reactions[r] + (mine ? -1 : 1),
                                      },
                                    }
                                  : p,
                              ),
                            }))
                          }
                        >
                          <span aria-hidden="true">{REACTION_EMOJI[r]}</span> {post.reactions[r]}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      className={s.linkButton}
                      aria-expanded={!!open[post.id]}
                      onClick={() => setOpen((o) => ({ ...o, [post.id]: !o[post.id] }))}
                    >
                      <MessageSquare size={14} aria-hidden="true" />{' '}
                      {post.commentCount ? `${post.commentCount} comments` : 'Comment'}
                    </button>
                    {coachTools && (
                      <button
                        type="button"
                        className={s.linkButton}
                        onClick={() =>
                          void command(
                            { action: 'pin', id: post.id, pinned: !post.pinned },
                            (f) => ({
                              ...f,
                              posts: f.posts.map((p) =>
                                p.id === post.id ? { ...p, pinned: !p.pinned } : p,
                              ),
                            }),
                          )
                        }
                      >
                        <Pin size={14} aria-hidden="true" /> {post.pinned ? 'Unpin' : 'Pin'}
                      </button>
                    )}
                    {post.canDelete && (
                      <button
                        type="button"
                        className={s.linkButton}
                        onClick={() => {
                          if (!window.confirm('Delete this post?')) return;
                          void command({ action: 'deletePost', id: post.id }, (f) => ({
                            ...f,
                            posts: f.posts.filter((p) => p.id !== post.id),
                          }));
                        }}
                      >
                        <Trash2 size={14} aria-hidden="true" /> Delete
                      </button>
                    )}
                  </div>
                  {open[post.id] && (
                    <div className={s.comments}>
                      {post.comments.map((c) => (
                        <p key={c.id} className={s.comment}>
                          <strong>{c.author.name}</strong>
                          {c.text} <time dateTime={c.createdAt}>· {timeAgo(c.createdAt)}</time>
                        </p>
                      ))}
                      <form
                        className={s.commentForm}
                        onSubmit={(event) => {
                          event.preventDefault();
                          const text = (replies[post.id] ?? '').trim();
                          if (!text) return;
                          setReplies((r) => ({ ...r, [post.id]: '' }));
                          void command({ action: 'comment', postId: post.id, text }, (f) => ({
                            ...f,
                            posts: f.posts.map((p) =>
                              p.id === post.id
                                ? {
                                    ...p,
                                    commentCount: p.commentCount + 1,
                                    comments: [
                                      ...p.comments,
                                      {
                                        id: `local-${Date.now()}`,
                                        text,
                                        createdAt: new Date().toISOString(),
                                        author: {
                                          id: workspace.user.id,
                                          name: workspace.user.name,
                                        },
                                      },
                                    ],
                                  }
                                : p,
                            ),
                          }));
                        }}
                      >
                        <input
                          aria-label={`Reply to ${post.author.name}`}
                          maxLength={500}
                          value={replies[post.id] ?? ''}
                          onChange={(e) => setReplies((r) => ({ ...r, [post.id]: e.target.value }))}
                          placeholder="Write a reply…"
                        />
                        <button className="button outline small">Reply</button>
                      </form>
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>
        <aside className={s.side} aria-label="Challenges">
          <section className={s.panel}>
            <h3>
              <Trophy size={18} aria-hidden="true" /> Challenges
            </h3>
            <p>Log your progress every day and climb the leaderboard.</p>
            {shown && !shown.challenges.length && (
              <p className={s.empty}>
                {coachTools
                  ? 'Start this month’s challenge below.'
                  : 'No challenge is running yet.'}
              </p>
            )}
            {shown?.challenges.map((c) => (
              <ChallengeCard
                key={c.id}
                challenge={c}
                canDelete={coachTools}
                onLog={(amount) =>
                  void command({ action: 'logChallenge', challengeId: c.id, amount }, (f) => ({
                    ...f,
                    challenges: f.challenges.map((x) =>
                      x.id === c.id ? { ...x, myTotal: x.myTotal + amount } : x,
                    ),
                  }))
                }
                onDelete={() => {
                  if (!window.confirm('Delete this challenge and its progress?')) return;
                  void command({ action: 'deleteChallenge', id: c.id }, (f) => ({
                    ...f,
                    challenges: f.challenges.filter((x) => x.id !== c.id),
                  }));
                }}
              />
            ))}
          </section>
          {coachTools && (
            <section className={s.panel}>
              {creating ? (
                <ChallengeForm
                  busy={busy}
                  onCancel={() => setCreating(false)}
                  onSubmit={(body) => {
                    setCreating(false);
                    void command(body);
                  }}
                />
              ) : (
                <button
                  type="button"
                  className="button lime"
                  style={{ width: '100%' }}
                  onClick={() => setCreating(true)}
                >
                  <Plus size={16} /> New challenge
                </button>
              )}
            </section>
          )}
        </aside>
      </div>
    </>
  );
}

function ChallengeCard({
  challenge,
  canDelete,
  onLog,
  onDelete,
}: {
  challenge: ChallengeView;
  canDelete: boolean;
  onLog: (amount: number) => void;
  onDelete: () => void;
}) {
  const [custom, setCustom] = useState('');
  const pct = Math.min(100, Math.round((challenge.myTotal / Math.max(1, challenge.goal)) * 100));
  return (
    <div className={s.challenge}>
      <div>
        <h4>{challenge.title}</h4>
        <small>
          {challenge.description || `Goal ${challenge.goal} ${challenge.unit}`} · ends{' '}
          {challenge.endsOn} · {challenge.participants} joined
        </small>
      </div>
      <div
        className={s.meter}
        role="progressbar"
        aria-label={`Your progress on ${challenge.title}`}
        aria-valuemin={0}
        aria-valuemax={challenge.goal}
        aria-valuenow={Math.min(challenge.goal, challenge.myTotal)}
      >
        <span style={{ width: `${pct}%` }} />
      </div>
      <small>
        You: {challenge.myTotal} / {challenge.goal} {challenge.unit} ({pct}%)
      </small>
      <div className={s.logRow}>
        {[1, 5, 10].map((n) => (
          <button key={n} type="button" className="button lime small" onClick={() => onLog(n)}>
            +{n}
          </button>
        ))}
        <input
          aria-label={`Custom amount of ${challenge.unit}`}
          inputMode="numeric"
          style={{ width: 80 }}
          value={custom}
          onChange={(e) => setCustom(e.target.value.replace(/\D/g, '').slice(0, 5))}
          placeholder="Other"
        />
        <button
          type="button"
          className="button outline small"
          disabled={!Number(custom)}
          onClick={() => {
            onLog(Number(custom));
            setCustom('');
          }}
        >
          Log
        </button>
      </div>
      {challenge.leaders.length > 0 && (
        <ol className={s.leaders} aria-label="Leaderboard">
          {challenge.leaders.map((l, i) => (
            <li key={l.userId}>
              <span>
                {['🥇', '🥈', '🥉'][i] ?? `${i + 1}.`} {l.name}
              </span>
              <b>{l.total}</b>
            </li>
          ))}
        </ol>
      )}
      {canDelete && (
        <button
          type="button"
          className={s.linkButton}
          onClick={onDelete}
          style={{ color: 'inherit' }}
        >
          <Trash2 size={14} aria-hidden="true" /> Delete challenge
        </button>
      )}
    </div>
  );
}

function ChallengeForm({
  busy,
  onSubmit,
  onCancel,
}: {
  busy: boolean;
  onSubmit: (body: CommunityCommand) => void;
  onCancel: () => void;
}) {
  const now = new Date();
  const suggestion = monthlyChallenges[now.getMonth()];
  const today = now.toISOString().slice(0, 10);
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 12)
    .toISOString()
    .slice(0, 10);
  return (
    <form
      className={s.form}
      onSubmit={(event) => {
        event.preventDefault();
        const f = new FormData(event.currentTarget);
        onSubmit({
          action: 'createChallenge',
          title: String(f.get('title')),
          description: String(f.get('description') ?? ''),
          unit: String(f.get('unit')) as (typeof CHALLENGE_UNITS)[number],
          goal: Number(f.get('goal')),
          startsOn: String(f.get('startsOn')),
          endsOn: String(f.get('endsOn')),
        });
      }}
    >
      <h3>New challenge</h3>
      <label>
        Title
        <input name="title" required maxLength={80} defaultValue={suggestion.title} />
      </label>
      <label>
        Description
        <input
          name="description"
          maxLength={400}
          defaultValue={`${suggestion.goal}. ${suggestion.dailyTarget}.`}
        />
      </label>
      <div className={s.formRow}>
        <label>
          Goal
          <input name="goal" type="number" min={1} max={1000000} required defaultValue={20} />
        </label>
        <label>
          Unit
          <select name="unit" defaultValue="sessions">
            {CHALLENGE_UNITS.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className={s.formRow}>
        <label>
          Starts
          <input name="startsOn" type="date" required defaultValue={today} />
        </label>
        <label>
          Ends
          <input name="endsOn" type="date" required defaultValue={monthEnd} />
        </label>
      </div>
      <div className={s.logRow}>
        <button className="button dark" disabled={busy}>
          Start challenge
        </button>
        <button type="button" className="button outline" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
