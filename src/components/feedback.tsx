'use client';
import { useState, useEffect } from 'react';
import { Star, LockKeyhole, Download, CheckCircle2 } from 'lucide-react';
import { fetchJson } from '@/lib/client';
import {
  dimensions,
  positives,
  improvements,
  satisfaction,
  outcomes,
  type Review,
  type Feed,
  type Command,
  type Answers,
  type Visit,
} from '@/lib/feedback';
import { keys, concern, report, sentiment } from '@/lib/feedback-insights';
import { BarChart } from './primitives/bar-chart';
import { useToast } from './primitives/toast';
import s from './feedback.module.css';

const blank: Answers = {
  coachRating: 0,
  communicationRating: 0,
  workoutRating: 0,
  explanationRating: 0,
  motivationRating: 0,
  personalAttentionRating: 0,
  progressRating: 0,
  overallRating: 0,
  recommendCoach: null,
  comments: '',
  anonymous: false,
  positive: [],
  improve: [],
};
type Save = (command: Command) => Promise<boolean>;
function Survey({
  session,
  review,
  save,
  busy,
}: {
  session: Visit;
  review?: Review;
  save: Save;
  busy: boolean;
}) {
  const [a, set] = useState<Answers>(review ?? blank);
  const count = keys.filter((k) => a[k]).length;
  return (
    <form
      className={s.stack}
      onSubmit={(e) => {
        e.preventDefault();
        void save({ action: 'submit', sessionId: session.id, answers: a, editId: review?.id });
      }}
    >
      <section className={s.panel}>
        <div className={s.row}>
          <h2>Rate your coach</h2>
          <small>
            {count} of {keys.length} ratings
          </small>
        </div>
        <p>Tap a star to rate {session.coach}.</p>
        {keys.map((k, i) => (
          <div key={k}>
            {i === 1 && <h3>Coaching experience</h3>}
            <div className={s.row}>
              {i > 0 && <strong>{dimensions[k]}</strong>}
              <div className={s.stars} role="group" aria-label={dimensions[k]}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <label key={n}>
                    <input
                      type="radio"
                      aria-label={n + ' out of 5 for ' + dimensions[k]}
                      name={k}
                      checked={a[k] === n}
                      required
                      onChange={() => set({ ...a, [k]: n })}
                    />
                    <Star
                      size={i ? 24 : 34}
                      fill={a[k] >= n ? 'currentColor' : 'none'}
                      data-on={a[k] >= n}
                    />
                  </label>
                ))}
              </div>
            </div>
          </div>
        ))}
      </section>
      <section className={s.panel}>
        <h3>Overall workout experience</h3>
        <div className={s.choices}>
          {satisfaction
            .map((text, i) => (
              <label key={text}>
                <input
                  type="radio"
                  required
                  name="overall"
                  checked={a.overallRating === i + 1}
                  onChange={() => set({ ...a, overallRating: i + 1 })}
                />
                {text}
              </label>
            ))
            .reverse()}
        </div>
        {(['positive', 'improve'] as const).map((k) => (
          <div key={k}>
            <h3>
              {k === 'positive' ? 'What did you like about your coach?' : 'Areas for improvement'}
            </h3>
            <div className={s.choices}>
              {(k === 'positive' ? positives : improvements).map((t) => {
                const selected = new Set<string>(a[k]);
                return (
                  <label key={t}>
                    <input
                      type="checkbox"
                      checked={selected.has(t)}
                      onChange={(e) => {
                        if (e.target.checked) selected.add(t);
                        else selected.delete(t);
                        set({ ...a, [k]: [...selected] });
                      }}
                    />
                    {t}
                  </label>
                );
              })}
            </div>
          </div>
        ))}
        <label>
          <strong>Additional comments</strong>
          <textarea
            rows={4}
            maxLength={2000}
            value={a.comments}
            placeholder="Share your suggestions or experience…"
            onChange={(e) => set({ ...a, comments: e.target.value })}
          />
        </label>
        <h3>Would you recommend your coach?</h3>
        <div className={s.choices}>
          {[true, false, null].map((v) => (
            <label key={String(v)}>
              <input
                type="radio"
                name="recommend"
                checked={a.recommendCoach === v}
                onChange={() => set({ ...a, recommendCoach: v })}
              />
              {v === null ? 'Skip' : v ? 'Yes' : 'No'}
            </label>
          ))}
        </div>
      </section>
      <section className={s.panel}>
        <h3>
          <LockKeyhole size={16} /> Your feedback is confidential
        </h3>
        <label className={s.check}>
          <input
            type="checkbox"
            disabled={!!review}
            checked={a.anonymous}
            onChange={(e) => set({ ...a, anonymous: e.target.checked })}
          />
          Anonymous to my coach
        </label>
        <p>
          Studio admins can view and export your name, comments and ratings for quality reviews and
          follow-up. With anonymity on, your rated coach, even if an admin, only sees ratings, tags
          and recommendation. Anonymous reviews reach your coach in groups of at least three
          distinct clients. Comments stay with other admins. Privacy is fixed after submission.
        </p>
        <p>One submission per completed session. Edit within 24 hours, until your coach replies.</p>
        <button className="button dark" disabled={busy}>
          {busy ? 'Saving…' : review ? 'Save changes' : 'Submit feedback'}
        </button>
      </section>
    </form>
  );
}

function Client({ feed, save, busy }: { feed: Feed; save: Save; busy: boolean }) {
  const [choice, choose] = useState('');
  const [editing, edit] = useState(false);
  const session = feed.sessions.find((v) => v.id === choice) ?? feed.sessions[0];
  const review = feed.mine.find((r) => r.sessionId === session?.id);
  return (
    <div className={s.stack}>
      <section className={s.panel}>
        <h2>Session feedback</h2>
        {session ? (
          <label>
            Completed session
            <select
              value={session.id}
              onChange={(e) => {
                choose(e.target.value);
                edit(false);
              }}
            >
              {feed.sessions.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.date} · {v.title} · {v.coach}
                  {feed.mine.some((r) => r.sessionId === v.id) ? ' ✓' : ''}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p>
            After you attend a session and your coach completes it, you can leave feedback here.
          </p>
        )}
      </section>
      {session &&
        (review && !editing ? (
          <section className={s.panel}>
            <h3>
              <CheckCircle2 size={20} /> Thank you for helping us improve!
            </h3>
            <p>
              {review.coachRating}/5 · {review.coach} · {review.anonymous ? 'Anonymous' : 'Named'}
            </p>
            <p>{review.comments}</p>
            {review.reply && (
              <blockquote>
                <strong>Coach response</strong>
                <p>{review.reply}</p>
              </blockquote>
            )}
            {review.editable ? (
              <button className="button outline" onClick={() => edit(true)}>
                Edit feedback
              </button>
            ) : (
              <small>Editing closed</small>
            )}
          </section>
        ) : (
          <Survey
            key={session.id}
            session={session}
            review={review}
            busy={busy}
            save={async (c) => {
              const saved = await save(c);
              if (saved) edit(false);
              return saved;
            }}
          />
        ))}
    </div>
  );
}

const pct = (n: number | null) => (n === null ? '—' : Math.round(n * 100) + '%');
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
function Analytics({ rows, visits }: { rows: Review[]; visits: Visit[] }) {
  const { attendance, retention } = outcomes(visits);
  const votes = rows.filter((r) => r.recommendCoach !== null);
  const recurring = improvements
    .map((tag) => ({ tag, count: rows.filter((r) => r.improve.includes(tag)).length }))
    .filter((t) => t.count >= 2)
    .sort((a, b) => b.count - a.count);
  const months = [...new Set(rows.map((r) => r.date.slice(0, 7)).filter(Boolean))].sort();
  const cards = [
    [
      rows.length ? mean(rows.map((r) => r.coachRating)).toFixed(1) + '/5' : '—',
      'Average coach rating',
    ],
    [rows.length, 'Responses'],
    [
      pct(rows.length ? rows.filter((r) => r.overallRating >= 3).length / rows.length : null),
      'Positive feedback',
    ],
    [
      pct(votes.length ? votes.filter((r) => r.recommendCoach).length / votes.length : null),
      'Recommend · ' + votes.length + ' votes',
    ],
    [pct(attendance), 'Session attendance'],
    [pct(retention), 'Returning clients'],
  ];
  return (
    <section className={s.panel}>
      <h2>Coach performance overview</h2>
      <div className={s.cards}>
        {cards.map(([value, title]) => (
          <div key={title}>
            <b>{value}</b>
            {title}
          </div>
        ))}
      </div>
      <small>
        Positive means satisfied or very satisfied. Attendance uses live class consent, same-day
        studio check-in for completed bookings, and finished workout logs. Returning clients
        attended on at least two dates. Both measures use session dates and ignore review flags.
      </small>
      {rows.length > 0 && (
        <>
          <h3>Category performance</h3>
          {keys.slice(1).map((k) => {
            const ratio = mean(rows.map((r) => r[k])) / 5;
            return (
              <div key={k}>
                <div className={s.row}>
                  <span>{dimensions[k]}</span>
                  <b>{pct(ratio)}</b>
                </div>
                <progress max={1} value={ratio} aria-label={dimensions[k]} />
              </div>
            );
          })}
          <h3>Monthly coach rating · out of 5</h3>
          {months.length ? (
            <BarChart
              caption="Average rating by submission month and response count"
              data={months.map((m) => {
                const group = rows.filter((r) => r.date.startsWith(m));
                return {
                  key: m,
                  label: m + ' (' + group.length + ')',
                  value: Number(mean(group.map((r) => r.coachRating)).toFixed(2)),
                };
              })}
            />
          ) : (
            <p>Anonymous dates are hidden.</p>
          )}
          <h3>Recurring concerns</h3>
          {recurring.length ? (
            recurring.map((t) => (
              <div className={s.row} key={t.tag}>
                {t.tag}
                <b>{t.count} mentions</b>
              </div>
            ))
          ) : (
            <p>No improvement tag appears twice in this selection.</p>
          )}
        </>
      )}
    </section>
  );
}
function Inbox({
  feed,
  admin,
  save,
  busy,
}: {
  feed: Feed;
  admin: boolean;
  save: Save;
  busy: boolean;
}) {
  const [coach, setCoach] = useState(''),
    [client, setClient] = useState(''),
    [from, setFrom] = useState(''),
    [until, setUntil] = useState(''),
    [flag, setFlag] = useState('');
  const matches = (r: Visit | Review) =>
    (!coach || coach === r.coachId) &&
    (!client || client === r.clientId) &&
    (!from || from <= r.date) &&
    (!until || (!!r.date && r.date <= until));
  const rows = feed.reviews
    .filter((r) => matches(r) && (!flag || (flag === 'low' ? r.coachRating <= 2 : concern(r))))
    .sort((a, b) => b.date.localeCompare(a.date));
  function download() {
    const url = URL.createObjectURL(
      new Blob(['\uFEFF', report(rows)], { type: 'text/csv;charset=utf-8' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = 'confidential-feedback.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <div className={s.stack}>
      {admin && (
        <>
          <section className={s.panel}>
            <div className={s.row}>
              <h2>Client feedback</h2>
              <button className="button outline" onClick={download} disabled={!rows.length}>
                <Download size={16} /> Export CSV
              </button>
            </div>
            <div className={s.filters}>
              <label>
                Coach
                <select value={coach} onChange={(e) => setCoach(e.target.value)}>
                  <option value="">All coaches</option>
                  {[
                    ...new Map([...feed.reviews, ...feed.visits].map((r) => [r.coachId, r.coach])),
                  ].map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Client
                <select value={client} onChange={(e) => setClient(e.target.value)}>
                  <option value="">All clients</option>
                  {[
                    ...new Map(
                      feed.reviews.filter((r) => r.clientId).map((r) => [r.clientId, r.client]),
                    ),
                  ].map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                From
                <input
                  type="date"
                  max={until}
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                />
              </label>
              <label>
                Through
                <input
                  type="date"
                  min={from}
                  value={until}
                  onChange={(e) => setUntil(e.target.value)}
                />
              </label>
              <label>
                Responses
                <select value={flag} onChange={(e) => setFlag(e.target.value)}>
                  <option value="">All feedback</option>
                  <option value="low">1–2 stars</option>
                  <option value="risk">Needs follow-up</option>
                </select>
              </label>
            </div>
            <small>
              Use IST submission dates. Your own anonymous reviews omit dates and client details.
              Keep exported reports confidential.
            </small>
          </section>
          <Analytics rows={rows} visits={feed.visits.filter(matches)} />
        </>
      )}
      <section className={s.panel}>
        <h2>
          {admin ? 'Responses' : 'Feedback from your clients'} · {rows.length}
        </h2>
        {admin && (
          <small>
            Follow-up flags indicate low ratings, dissatisfaction, a negative recommendation or
            negative wording. AI sentiment is a local English estimate. Check comments before taking
            action.
          </small>
        )}
        {!rows.length && <p>No feedback to show yet.</p>}
        {rows.map((r) => (
          <article key={r.id}>
            <div className={s.row}>
              <strong>
                {r.client} {admin && ' · ' + r.coach}
              </strong>
              <b>★ {r.coachRating}/5</b>
            </div>
            <small>
              {r.date} {r.anonymous && ' · Anonymous to coach'} ·{' '}
              {satisfaction[r.overallRating - 1]} {admin && concern(r) && ' · Needs follow-up'}
            </small>
            <p>{r.comments}</p>
            {admin && r.comments && <small>Estimated sentiment · {sentiment(r.comments)}</small>}
            {!!r.positive.length && (
              <p>
                <b>Strengths</b> · {r.positive.join(' · ')}
              </p>
            )}
            {!!r.improve.length && (
              <p>
                <b>Improve</b> · {r.improve.join(' · ')}
              </p>
            )}
            <details>
              <summary>Rating details</summary>
              {keys.slice(1).map((k) => (
                <p key={k}>
                  {dimensions[k]} · {r[k]}/5
                </p>
              ))}
              <p>
                Recommend ·{' '}
                {r.recommendCoach === null ? 'Skipped' : r.recommendCoach ? 'Yes' : 'No'}
              </p>
            </details>
            {r.reply && (
              <blockquote>
                <b>Coach response</b>
                <p>{r.reply}</p>
              </blockquote>
            )}
            {r.canReply && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void save({
                    action: 'reply',
                    id: r.id,
                    response: String(new FormData(e.currentTarget).get('response')),
                  });
                }}
              >
                <textarea
                  required
                  name="response"
                  aria-label="Reply to feedback"
                  placeholder="Write a private response…"
                  maxLength={1000}
                />
                <button className="button outline" disabled={busy}>
                  Send response
                </button>
              </form>
            )}
          </article>
        ))}
      </section>
    </div>
  );
}

function example(): Feed {
  const sessions = ['Strength foundations', 'Functional training', 'Mobility'].map((title, i) => ({
    id: String(i),
    coach: 'Alex Morgan',
    coachId: 'alex',
    clientId: 'demo',
    attended: true,
    date: '2026-12-0' + (i + 1),
    title,
  }));
  const reviews: Review[] = sessions.map((v, i) => ({
    ...blank,
    ...v,
    client: ['Asha', 'Ravi', 'Sam'][i],
    clientId: String(i),
    sessionId: '',
    editable: false,
    canReply: true,
    reply: '',
    coachRating: [5, 2, 4][i],
    communicationRating: 4,
    explanationRating: 5,
    personalAttentionRating: 3,
    motivationRating: 4,
    workoutRating: 4,
    progressRating: 4,
    overallRating: i === 1 ? 1 : 4,
    recommendCoach: i !== 1,
    comments: ['Excellent guidance!', 'Felt rushed today.', 'Very supportive coach.'][i],
    improve: i ? [improvements[0]] : [],
  }));
  return {
    sessions,
    mine: [],
    reviews,
    visits: reviews.map((r, i) => ({ ...sessions[i], clientId: r.clientId })),
  };
}
export function Feedback({
  admin,
  coach,
  trainee,
  demo,
}: {
  admin: boolean;
  coach: boolean;
  trainee: boolean;
  demo: boolean;
}) {
  const [feed, setFeed] = useState<Feed | null>(() => (demo ? example() : null));
  const [personal, setPersonal] = useState(!coach);
  const [error, fail] = useState('');
  const [busy, pending] = useState(false);
  const toast = useToast();
  useEffect(() => {
    if (demo) return;
    let active = true;
    fetchJson<Feed>('/api/feedback')
      .then((data) => {
        if (active) setFeed(data);
      })
      .catch((e) => {
        if (active) fail(e.message);
      });
    return () => {
      active = false;
    };
  }, [demo]);
  async function save(c: Command) {
    if (!feed || busy) return false;
    pending(true);
    fail('');
    try {
      if (demo) {
        if (c.action === 'reply')
          setFeed({
            ...feed,
            reviews: feed.reviews.map((r) =>
              r.id === c.id ? { ...r, reply: c.response, canReply: false } : r,
            ),
          });
        else {
          const session = feed.sessions.find((v) => v.id === c.sessionId)!;
          const item = {
            ...c.answers,
            ...session,
            sessionId: c.sessionId,
            client: 'Demo client',
            editable: true,
            reply: '',
            canReply: false,
          };
          setFeed({
            ...feed,
            mine: [item, ...feed.mine.filter((r) => r.sessionId !== c.sessionId)],
          });
        }
      } else {
        await fetchJson('/api/feedback', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(c),
        });
        setFeed(await fetchJson<Feed>('/api/feedback'));
      }
      toast.show(
        c.action === 'reply' ? 'Response saved' : 'Thank you for helping us improve!',
        'success',
      );
      return true;
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Please try again.';
      fail(message);
      toast.show(message, 'error');
      return false;
    } finally {
      pending(false);
    }
  }
  return (
    <div className={s.wrap}>
      {coach && (trainee || demo) && (
        <div className={s.tabs}>
          {['Received feedback', 'Give feedback'].map((label, i) => (
            <button
              className="button outline"
              aria-pressed={personal === !!i}
              key={label}
              onClick={() => setPersonal(!!i)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {demo && <small>Illustrative data · changes last until you leave this screen.</small>}
      {error && <p role="alert">{error}</p>}
      {feed ? (
        personal ? (
          <Client feed={feed} busy={busy} save={save} />
        ) : (
          <Inbox admin={admin} feed={feed} busy={busy} save={save} />
        )
      ) : (
        !error && <p role="status">Loading feedback…</p>
      )}
    </div>
  );
}
