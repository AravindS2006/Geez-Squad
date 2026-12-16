'use client';
/**
 * Private chat between a trainee and their coach. Polls the open
 * thread every 5 s and the contact list every 20 s while the tab is visible. The sample
 * workspace keeps messages in memory.
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowLeft, Send } from 'lucide-react';
import type { WorkspaceData } from '@/lib/types';
import { timeAgo, type ContactView, type MessageView } from '@/lib/community';
import { ApiClientError, fetchJson } from '@/lib/client';
import { VoiceComposer } from './voice-composer';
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

function sampleContacts(workspace: WorkspaceData): ContactView[] {
  const coach = !!(workspace.permissions?.coach ?? workspace.user.role === 'coach');
  const people = coach
    ? workspace.clients
        .slice(0, 4)
        .map((c) => ({ id: c.id, name: c.name, role: 'trainee' as const, label: 'Trainee' }))
    : [{ id: 'coach', name: 'Coach Alex', role: 'coach' as const, label: 'Your coach' }];
  return people.map((p, i) => ({
    ...p,
    unread: i === 0 ? 2 : 0,
    last: {
      text: i === 0 ? 'Hips feel so much freer after today’s mobility flow 🙌' : 'See you at 6!',
      createdAt: new Date(Date.now() - (i + 1) * 3600000).toISOString(),
      mine: i !== 0,
    },
  }));
}

export function Messages({
  workspace,
  initialPeerId,
}: {
  workspace: WorkspaceData;
  initialPeerId: string | null;
}) {
  const [contacts, setContacts] = useState<ContactView[] | null>(null);
  const [peer, setPeer] = useState<string | null>(initialPeerId);
  const [thread, setThread] = useState<MessageView[]>([]);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const demoAudio = useRef(new Map<string, string>());
  useEffect(() => {
    const urls = demoAudio.current;
    return () => {
      for (const url of urls.values()) URL.revokeObjectURL(url);
      urls.clear();
    };
  }, []);
  const bubbles = useRef<HTMLDivElement>(null);
  const demoThreads = useRef<Record<string, MessageView[]>>({});
  // The conversation on screen. A thread response for anyone else (a slow request that
  // finishes after the member switched people) is dropped, so one person's messages never
  // show under another person's name.
  const openPeer = useRef<string | null>(initialPeerId);

  // The sample workspace shows in-memory conversations once hydrated (they use the clock).
  const hydrated = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
  const demoContacts = useMemo(
    () => (workspace.demo && hydrated ? sampleContacts(workspace) : null),
    [workspace, hydrated],
  );
  const shownContacts = contacts ?? demoContacts;
  const loadContacts = useCallback(async () => {
    if (workspace.demo) return;
    try {
      const data = await fetchJson<{ contacts: ContactView[] }>('/api/messages');
      setContacts(data.contacts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Messages are unavailable right now.');
    }
  }, [workspace]);

  const loadThread = useCallback(
    async (id: string) => {
      if (workspace.demo) {
        demoThreads.current[id] ??= [
          {
            id: 'd1',
            text: 'Great session today! Remember: slow and controlled on the way down.',
            createdAt: new Date(Date.now() - 7200000).toISOString(),
            mine: !!(workspace.permissions?.coach ?? workspace.user.role === 'coach'),
            readAt: null,
          },
          {
            id: 'd2',
            text: 'Hips feel so much freer after today’s mobility flow 🙌',
            createdAt: new Date(Date.now() - 3600000).toISOString(),
            mine: !(workspace.permissions?.coach ?? workspace.user.role === 'coach'),
            readAt: null,
          },
        ];
        if (openPeer.current === id) setThread([...demoThreads.current[id]]);
        return;
      }
      try {
        const data = await fetchJson<{ messages: MessageView[] }>(
          `/api/messages?with=${encodeURIComponent(id)}`,
        );
        if (openPeer.current !== id) return;
        setThread(data.messages);
        setContacts((list) => list?.map((c) => (c.id === id ? { ...c, unread: 0 } : c)) ?? list);
      } catch (err) {
        if (openPeer.current !== id) return;
        if (err instanceof ApiClientError && [401, 403, 404].includes(err.status)) {
          setThread([]);
          setPeer(null);
          openPeer.current = null;
          setDraft('');
          void loadContacts();
        }
        setError(err instanceof Error ? err.message : 'This conversation is unavailable.');
      }
    },
    [workspace, loadContacts],
  );

  useEffect(() => {
    if (workspace.demo) return;
    const tick = () => {
      if (!document.hidden) void loadContacts();
    };
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 20000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [loadContacts, workspace.demo]);

  // Switching people clears the previous thread and draft before the new one loads.
  const openConversation = useCallback((id: string | null) => {
    openPeer.current = id;
    setPeer(id);
    setThread([]);
    setDraft('');
    setError('');
  }, []);

  useEffect(() => {
    if (!peer) return;
    void loadThread(peer);
    if (workspace.demo) return;
    const timer = setInterval(() => {
      if (!document.hidden) void loadThread(peer);
    }, 5000);
    return () => clearInterval(timer);
  }, [peer, loadThread, workspace.demo]);

  useEffect(() => {
    bubbles.current?.scrollTo({ top: bubbles.current.scrollHeight });
  }, [thread.length]);

  const current = shownContacts?.find((c) => c.id === peer) ?? null;

  async function send() {
    const text = draft.trim();
    if (!text || !peer) return;
    setDraft('');
    const local: MessageView = {
      id: `local-${Date.now()}`,
      text,
      createdAt: new Date().toISOString(),
      mine: true,
      readAt: null,
    };
    const to = peer;
    setThread((t) => [...t, local]);
    if (workspace.demo) {
      demoThreads.current[peer] = [...(demoThreads.current[peer] ?? []), local];
      return;
    }
    setSending(true);
    try {
      await fetchJson('/api/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recipientId: to, text }),
      });
      await loadThread(to);
      void loadContacts();
    } catch (err) {
      if (openPeer.current !== to) return;
      setError(err instanceof Error ? err.message : 'Message not sent. Please retry.');
      setThread((t) => t.filter((m) => m.id !== local.id));
      setDraft(text);
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <PageHeading
        eyebrow="PRIVATE CHAT"
        title="Messages"
        text={
          (workspace.permissions?.coach ?? workspace.user.role === 'coach')
            ? 'Send private messages and voice notes to your assigned members.'
            : 'Send private messages and voice notes to your coach.'
        }
      />
      {error && (
        <p className="inline-error" role="alert">
          {error}
        </p>
      )}
      <div className={s.chat} data-open={!!peer}>
        <nav className={s.contacts} aria-label="Conversations">
          {!shownContacts && <p className={s.empty}>Loading conversations…</p>}
          {shownContacts && !shownContacts.length && (
            <p className={s.empty}>
              No one to message yet. Once a coach is assigned to you, they appear here.
            </p>
          )}
          {shownContacts?.map((c) => (
            <button
              key={c.id}
              type="button"
              className={s.contact}
              aria-current={c.id === peer}
              onClick={() => {
                if (c.id !== peer) openConversation(c.id);
              }}
            >
              <span className={s.avatar} data-staff={c.role !== 'trainee'} aria-hidden="true">
                {initials(c.name)}
              </span>
              <span>
                <strong>{c.name}</strong>
                <small>{c.last ? `${c.last.mine ? 'You: ' : ''}${c.last.text}` : c.label}</small>
              </span>
              {c.unread > 0 ? (
                <span className={s.unread} aria-label={`${c.unread} unread`}>
                  {c.unread}
                </span>
              ) : (
                <small>{c.last ? timeAgo(c.last.createdAt) : ''}</small>
              )}
            </button>
          ))}
        </nav>
        <section className={s.thread} aria-label={current ? `Chat with ${current.name}` : 'Chat'}>
          {current ? (
            <>
              <header className={s.threadHead}>
                <button
                  type="button"
                  className={`icon-button ${s.back}`}
                  aria-label="Back to conversations"
                  onClick={() => openConversation(null)}
                >
                  <ArrowLeft size={18} />
                </button>
                <span
                  className={s.avatar}
                  data-staff={current.role !== 'trainee'}
                  aria-hidden="true"
                >
                  {initials(current.name)}
                </span>
                <span>
                  <strong>{current.name}</strong>
                  <br />
                  <small>{current.label}</small>
                </span>
              </header>
              <div className={s.bubbles} ref={bubbles} role="log" aria-live="polite">
                {!thread.length && (
                  <p className={s.empty}>Say hello 👋 Messages are private between you two.</p>
                )}
                {thread.map((m) => (
                  <div key={m.id} className={s.bubble} data-mine={m.mine}>
                    {m.voice ? (
                      <audio
                        controls
                        preload="none"
                        aria-label="Voice note"
                        src={
                          workspace.demo
                            ? m.localAudio
                            : '/api/messages/voice?id=' + encodeURIComponent(m.id)
                        }
                      />
                    ) : (
                      m.text
                    )}
                    <time dateTime={m.createdAt}>
                      {timeAgo(m.createdAt)}
                      {m.mine && m.readAt ? ' · Seen' : ''}
                    </time>
                  </div>
                ))}
              </div>
              <div>
                <VoiceComposer
                  key={current.id}
                  peer={current.id}
                  demo={!!workspace.demo}
                  onSent={(blob) => {
                    if (blob) {
                      const id = crypto.randomUUID();
                      demoAudio.current.set(id, URL.createObjectURL(blob));
                      const local = {
                        id,
                        localAudio: demoAudio.current.get(id),
                        text: 'Voice note',
                        voice: true,
                        mine: true,
                        createdAt: new Date().toISOString(),
                        readAt: null,
                      };
                      demoThreads.current[current.id] = [
                        ...(demoThreads.current[current.id] ?? []),
                        local,
                      ];
                      setThread((t) => [...t, local]);
                    } else {
                      void loadThread(current.id);
                      void loadContacts();
                    }
                  }}
                />
                <form
                  className={s.send}
                  onSubmit={(event) => {
                    event.preventDefault();
                    void send();
                  }}
                >
                  <label className="sr-only" htmlFor="message-draft">
                    Message {current.name}
                  </label>
                  <textarea
                    id="message-draft"
                    value={draft}
                    maxLength={2000}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void send();
                      }
                    }}
                    placeholder={`Message ${current.name.split(' ')[0]}…`}
                  />
                  <button
                    className="button dark"
                    disabled={sending || !draft.trim()}
                    aria-label="Send"
                  >
                    <Send size={16} />
                  </button>
                </form>
              </div>
            </>
          ) : (
            <p className={s.empty}>Choose a conversation to start chatting.</p>
          )}
        </section>
      </div>
    </>
  );
}
