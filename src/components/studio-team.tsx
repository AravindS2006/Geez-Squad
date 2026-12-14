'use client';
import { useCallback, useEffect, useState } from 'react';
import { fetchJson } from '@/lib/client';
import { Avatar } from './ui';
import s from './assignments.module.css';
import { ShieldCheck, UserRoundCog, Search } from 'lucide-react';
type Team = {
  history: { id: string; memberId: string; assignedAt: string; endedAt: string; note: string }[];
  ownerId: string;
  grants: {
    id: string;
    userId: string;
    role: string;
    status: string;
    user: { name: string; email: string };
  }[];
  requests: { id: string; email: string; status: string; expiresAt: string }[];
  members: {
    id: string;
    name: string;
    primaryCoach: { coachId: string; assignedAt: string; note: string } | null;
  }[];
};
export function StudioTeam() {
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [data, setData] = useState<Team | null>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const refresh = useCallback(async () => setData(await fetchJson<Team>('/api/studio-team')), []);
  useEffect(() => {
    void refresh().catch((e) => setError(e.message));
  }, [refresh]);
  async function act(command: Record<string, unknown>) {
    setAssigning(command.action === 'assign');
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await fetchJson('/api/studio-team', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(command),
      });
      await refresh();
      setNotice(
        command.action === 'invite'
          ? 'Coach invitation email sent. The recipient must verify and accept inside the app.'
          : command.action === 'assign'
            ? 'Assignment saved.'
            : 'Team access updated.',
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Please retry.');
      await refresh().catch(() => {});
    } finally {
      setBusy(false);
    }
  }
  const coaches = [
    ...new Map(
      data?.grants.filter((g) => g.status === 'active').map((g) => [g.userId, g]),
    ).values(),
  ];
  const members = data?.members ?? [];
  const loads = new Map<string, number>();
  for (const member of members) {
    const id = member.primaryCoach?.coachId ?? 'none';
    loads.set(id, (loads.get(id) ?? 0) + 1);
  }
  const history = new Map<string, Team['history']>();
  for (const item of data?.history ?? []) {
    const list = history.get(item.memberId) ?? [];
    list.push(item);
    history.set(item.memberId, list);
  }
  const shown = members
    .filter(
      (m) =>
        (filter === 'all' || (m.primaryCoach?.coachId ?? 'none') === filter) &&
        m.name.toLowerCase().includes(search.trim().toLowerCase()),
    )
    .sort(
      (a, b) => Number(!!a.primaryCoach) - Number(!!b.primaryCoach) || a.name.localeCompare(b.name),
    );
  return (
    <>
      <section className={'panel ' + s.panel} aria-labelledby="assignment-title">
        <div className={s.top}>
          <div>
            <span className="eyebrow">COACHING</span>
            <h2 id="assignment-title">
              <UserRoundCog size={22} aria-hidden />
              Primary coach assignments
            </h2>
          </div>
          <label className={s.search}>
            <Search size={17} aria-hidden />
            <input
              aria-label="Search trainees"
              type="search"
              placeholder="Search trainees"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
        </div>
        <p>
          Choose one coach per trainee. Changes save immediately and end the previous coach’s
          profile access.
        </p>
        {data ? (
          <>
            <div className={s.filters} role="group" aria-label="Filter by coach">
              {[
                ['all', 'All trainees', members.length],
                ['none', 'Unassigned', loads.get('none') ?? 0],
                ...coaches.map((g) => [g.userId, g.user.name, loads.get(g.userId) ?? 0] as const),
              ].map(([id, label, n]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={filter === id}
                  onClick={() => setFilter(String(id))}
                >
                  {label}
                  <b>{n}</b>
                </button>
              ))}
            </div>
            {assigning && (
              <div aria-live="polite">
                {error ? (
                  <p className="inline-error" role="alert">
                    {error}
                  </p>
                ) : (
                  <p role="status">{busy ? 'Saving assignment…' : notice}</p>
                )}
              </div>
            )}
            {shown.length > 0 ? (
              <ul className={s.list}>
                {shown.map((m, i) => {
                  const past = history.get(m.id) ?? [];
                  return (
                    <li key={m.id}>
                      <div className={s.person}>
                        <Avatar name={m.name} index={i} small />
                        <div>
                          <strong>{m.name}</strong>
                          {m.primaryCoach ? (
                            <small>
                              Assigned{' '}
                              {new Date(m.primaryCoach.assignedAt).toLocaleDateString('en-IN', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                              })}
                            </small>
                          ) : (
                            <small className={s.pending}>Awaiting assignment</small>
                          )}
                        </div>
                      </div>
                      <label>
                        <span className="sr-only">Primary coach for {m.name}</span>
                        <select
                          aria-label={'Primary coach for ' + m.name}
                          disabled={busy}
                          value={m.primaryCoach?.coachId ?? ''}
                          onChange={(e) =>
                            void act({
                              action: 'assign',
                              memberId: m.id,
                              coachId: e.target.value || null,
                            })
                          }
                        >
                          <option value="">Unassigned · Admin can coach</option>
                          {m.primaryCoach &&
                            !coaches.some((g) => g.userId === m.primaryCoach?.coachId) && (
                              <option disabled value={m.primaryCoach.coachId}>
                                Coach unavailable
                              </option>
                            )}
                          {coaches.map((g) => (
                            <option key={g.userId} value={g.userId}>
                              {g.user.name} ({g.role}) · {loads.get(g.userId) ?? 0} assigned
                            </option>
                          ))}
                        </select>
                      </label>
                      {(m.primaryCoach?.note || past.length > 0) && (
                        <details>
                          <summary>Coaching notes &amp; assignment history</summary>
                          {m.primaryCoach?.note && <p>Current assignment: {m.primaryCoach.note}</p>}
                          {past.map((h) => (
                            <p key={h.id}>
                              {new Date(h.assignedAt).toLocaleDateString('en-IN')} –{' '}
                              {new Date(h.endedAt).toLocaleDateString('en-IN')}:{' '}
                              {h.note || 'No note recorded'}
                            </p>
                          ))}
                        </details>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className={s.empty}>
                {!members.length
                  ? 'Add a member to start assigning coaches.'
                  : search
                    ? 'No trainees match your search.'
                    : filter === 'none'
                      ? 'Every trainee has a coach.'
                      : 'No trainees assigned to this coach.'}
                {(search || filter !== 'all') && (
                  <button
                    className="button outline"
                    onClick={() => {
                      setFilter('all');
                      setSearch('');
                    }}
                  >
                    Show all trainees
                  </button>
                )}
              </div>
            )}
          </>
        ) : (
          !error && <p role="status">Loading assignments…</p>
        )}
      </section>
      <section className="panel team-access" aria-labelledby="team-access-title">
        <div className="section-title">
          <div>
            <span className="eyebrow">PERMISSIONS</span>
            <h2 id="team-access-title">
              <ShieldCheck size={22} aria-hidden="true" /> Studio access
            </h2>
            <p>
              Admins manage the studio. Coaches see assigned trainees and classes they host.
              Directory job titles do not grant app access.
            </p>
          </div>
        </div>
        <form
          className="form-stack"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void act({ action: 'invite', email: f.get('email') });
          }}
        >
          <label>
            Coach’s personal email
            <input
              name="email"
              type="email"
              required
              maxLength={254}
              placeholder="coach@gmail.com"
            />
          </label>
          <button className="button dark" disabled={busy}>
            Send coach invitation email
          </button>
        </form>
        {!assigning && error && (
          <p className="inline-error" role="alert">
            {error}
          </p>
        )}
        {!assigning && <p role="status">{notice}</p>}
        <div className="team-access-list">
          {data?.grants.map((g) => (
            <article key={g.id} className="studio-request">
              <div>
                <h3>{g.user.name}</h3>
                <p>{g.user.email}</p>
                <span className="status-pill">
                  {g.role} · {g.status}
                  {g.userId === data.ownerId ? ' · Protected owner' : ''}
                </span>
              </div>
              {g.userId !== data.ownerId && g.role === 'coach' && (
                <div className="form-actions">
                  <button
                    className="button outline"
                    disabled={busy}
                    onClick={() =>
                      void act({
                        action: 'status',
                        userId: g.userId,
                        status: g.status === 'active' ? 'suspended' : 'active',
                      })
                    }
                  >
                    {g.status === 'active' ? 'Suspend coach' : 'Restore coach role'}
                  </button>
                  {g.status !== 'revoked' && (
                    <button
                      className="button outline"
                      disabled={busy}
                      onClick={() => {
                        if (
                          window.confirm(
                            'Revoke coaching access? Primary assignments will be cleared and upcoming/live classes will transfer to the admin.',
                          )
                        )
                          void act({ action: 'status', userId: g.userId, status: 'revoked' });
                      }}
                    >
                      Revoke coach
                    </button>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
        {!!data?.requests.filter((r) => r.status === 'pending').length && (
          <h3>Pending coach confirmations</h3>
        )}
        {data?.requests
          .filter((r) => r.status === 'pending')
          .map((r) => (
            <div className="studio-request" key={r.id}>
              <div>
                <strong>{r.email}</strong>
                <p>{Date.parse(r.expiresAt) > Date.now() ? 'Awaiting acceptance' : 'Expired'}</p>
              </div>
              <div className="form-actions">
                <button
                  className="button outline"
                  disabled={busy}
                  onClick={() => void act({ action: 'invite', email: r.email })}
                >
                  Send invitation email
                </button>
                <button
                  className="button outline"
                  disabled={busy}
                  onClick={() => void act({ action: 'withdraw', requestId: r.id })}
                >
                  Withdraw
                </button>
              </div>
            </div>
          ))}
      </section>
    </>
  );
}
