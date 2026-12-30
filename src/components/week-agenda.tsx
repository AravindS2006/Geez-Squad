'use client';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Link2,
  MapPin,
  Pencil,
  RefreshCw,
  Trash2,
  Users,
  Video,
} from 'lucide-react';
import type { ClassView, WorkspaceData } from '@/lib/types';
import { apiCommand, fetchJson } from '@/lib/client';
import { demoOperations } from '@/lib/studio-operations';
import {
  buildCalendarIcs,
  calendarExportFilename,
  detectEventCollisions,
  eventOverlapsWeek,
  eventRangeInZone,
  formatDayHeading,
  formatWeekdayShort,
  formatWeekRangeLabel,
  groupEventsByDay,
  onlineEventsFromWorkspace,
  physicalEventsFromDemo,
  shiftWeek,
  sortWaitlistQueue,
  validTimeZone,
  weekDays,
  weekStartDay,
  zoneDayKey,
  type CalendarEvent,
  type CalendarResponse,
} from '@/lib/calendar';
import type {
  CalendarConflict,
  CalendarConnectionsResponse,
  CalendarProvider,
  CalendarSyncSummary,
  OAuthCalendarProvider,
} from '@/lib/calendar-sync';
import { ScheduleForm } from './session-form';
import { EmptyState, Modal } from './ui';
import s from './week-agenda.module.css';

type KindFilter = 'all' | 'online' | 'physical';
type StatusFilter = 'all' | 'active';
type Snapshot = {
  key: string;
  events: CalendarEvent[];
  truncated: boolean;
  error: string;
};
type CancelTarget = {
  event: CalendarEvent;
  action: 'cancel' | 'complete';
};
type EditTarget = {
  workspace: WorkspaceData;
  session: ClassView;
};
type AppleFeedUrls = {
  feedUrl: string;
  webcalUrl: string;
};

function providerLabel(provider: CalendarProvider): string {
  if (provider === 'google') return 'Google Calendar';
  if (provider === 'outlook') return 'Outlook Calendar';
  return 'Apple Calendar';
}

function readLocationSearch() {
  return typeof window === 'undefined' ? '' : window.location.search;
}

function subscribeNoop() {
  return () => {};
}

function oauthCallbackBanner(search: string): { notice: string; error: string } | null {
  if (!search) return null;
  const params = new URLSearchParams(search);
  const provider = params.get('calendar');
  const status = params.get('status');
  if (provider !== 'google' && provider !== 'outlook') return null;
  if (status === 'connected') {
    return {
      notice: `${providerLabel(provider)} connected. Run Sync now to push committed sessions.`,
      error: '',
    };
  }
  if (status === 'denied') {
    return { notice: '', error: `${providerLabel(provider)} authorization was cancelled.` };
  }
  if (status === 'invalid_state') {
    return {
      notice: '',
      error: `${providerLabel(provider)} sign-in expired or failed verification. Try again.`,
    };
  }
  if (status === 'provider_error') {
    return {
      notice: '',
      error: `${providerLabel(provider)} could not complete connection. Please retry.`,
    };
  }
  return null;
}

function formatSyncTimestamp(value: string | null): string {
  if (!value) return 'Never synced';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Unknown';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

function triggerBlobDownload(filename: string, content: BlobPart, mimeType: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadFilenameFromResponse(response: Response, fallback: string) {
  const header = response.headers.get('Content-Disposition') ?? '';
  const match = /filename="([^"]+)"/.exec(header);
  return match?.[1] || fallback;
}

function viewerBadgeText(event: CalendarEvent): string | null {
  if (event.viewerStatus === 'hosting') return 'Hosting';
  if (event.viewerStatus === 'enrolled') return 'Enrolled';
  if (event.viewerStatus === 'booked') return 'Booked';
  if (event.viewerStatus === 'waitlisted') {
    return event.waitlistPosition ? `Waitlist #${event.waitlistPosition}` : 'Waitlisted';
  }
  return null;
}

export function WeekAgenda({ data, timeZone }: { data: WorkspaceData; timeZone: string }) {
  const safeZone = validTimeZone(timeZone);
  const [initialIso] = useState(() => new Date().toISOString());
  const [clockMs, setClockMs] = useState(() => Date.parse(initialIso));
  const todayKey = useMemo(() => zoneDayKey(initialIso, safeZone), [initialIso, safeZone]);
  const [selectedWeek, setSelectedWeek] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [reloadTick, setReloadTick] = useState(0);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmTarget, setConfirmTarget] = useState<CancelTarget | null>(null);
  const [editTarget, setEditTarget] = useState<EditTarget | null>(null);
  const [editError, setEditError] = useState('');
  const [connections, setConnections] = useState<CalendarConnectionsResponse | null>(null);
  const [syncError, setSyncError] = useState('');
  const [syncNotice, setSyncNotice] = useState('');
  const [syncBusy, setSyncBusy] = useState<string | null>(null);
  const [syncTick, setSyncTick] = useState(0);
  const [appleUrls, setAppleUrls] = useState<AppleFeedUrls | null>(null);
  const [copiedField, setCopiedField] = useState<'https' | 'webcal' | null>(null);

  const weekAnchor = weekStartDay(selectedWeek ?? todayKey);
  const days = useMemo(() => weekDays(weekAnchor), [weekAnchor]);
  const weekStart = days[0];
  const requestKey = `${weekStart}|${safeZone}|${reloadTick}`;

  useEffect(() => {
    if (data.demo) return;
    let active = true;
    const controller = new AbortController();
    const url = `/api/calendar?week=${encodeURIComponent(weekStart)}&tz=${encodeURIComponent(safeZone)}`;
    fetchJson<CalendarResponse>(url, { signal: controller.signal })
      .then((response) => {
        if (!active) return;
        setSnapshot({
          key: requestKey,
          events: response.events,
          truncated: response.truncated,
          error: '',
        });
      })
      .catch((err: unknown) => {
        if (!active || (err instanceof DOMException && err.name === 'AbortError')) return;
        setSnapshot({
          key: requestKey,
          events: [],
          truncated: false,
          error: err instanceof Error ? err.message : 'Your weekly schedule could not load.',
        });
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [data.demo, requestKey, safeZone, weekStart]);

  const demoEvents = useMemo(() => {
    if (!data.demo) return [];
    const online = onlineEventsFromWorkspace(data);
    const physical = physicalEventsFromDemo(demoOperations(), data.user.id);
    return [...online, ...physical]
      .filter((event) => eventOverlapsWeek(event, days, safeZone))
      .sort(
        (a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt) || a.key.localeCompare(b.key),
      );
  }, [data, days, safeZone]);

  const loading = !data.demo && snapshot?.key !== requestKey;
  const loadError = !data.demo && snapshot?.key === requestKey ? snapshot.error : '';
  const truncated = !data.demo && snapshot?.key === requestKey ? snapshot.truncated : false;
  const allWeekEvents = useMemo(
    () => (data.demo ? demoEvents : snapshot?.key === requestKey ? snapshot.events : []),
    [data.demo, demoEvents, requestKey, snapshot],
  );

  // Detect collisions across both online and physical active events before applying view filters.
  const collisions = useMemo(() => detectEventCollisions(allWeekEvents), [allWeekEvents]);
  const conflictCount = collisions.size;

  const filteredEvents = useMemo(
    () =>
      allWeekEvents.filter((event) => {
        if (kindFilter !== 'all' && event.kind !== kindFilter) return false;
        if (statusFilter === 'active' && event.status !== 'live' && event.status !== 'scheduled') {
          return false;
        }
        return true;
      }),
    [allWeekEvents, kindFilter, statusFilter],
  );

  const groupedAll = useMemo(
    () => groupEventsByDay(allWeekEvents, days, safeZone),
    [allWeekEvents, days, safeZone],
  );
  const groupedFiltered = useMemo(
    () => groupEventsByDay(filteredEvents, days, safeZone),
    [filteredEvents, days, safeZone],
  );
  const visibleGroups = useMemo(
    () =>
      selectedDay
        ? groupedFiltered.filter((group) => group.day === selectedDay)
        : groupedFiltered.filter((group) => group.events.length > 0),
    [groupedFiltered, selectedDay],
  );

  const onlineCount = filteredEvents.filter((event) => event.kind === 'online').length;
  const physicalCount = filteredEvents.filter((event) => event.kind === 'physical').length;
  const coach = data.user.role === 'coach' || Boolean(data.permissions?.coach);

  useEffect(() => {
    if (data.demo) return;
    let active = true;
    const controller = new AbortController();
    fetchJson<CalendarConnectionsResponse>('/api/calendar/connections', {
      signal: controller.signal,
    })
      .then((result) => {
        if (active) setConnections(result);
      })
      .catch(() => {
        if (active) setConnections(null);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [data.demo, syncTick]);

  const locationSearch = useSyncExternalStore(subscribeNoop, readLocationSearch, () => '');
  const callbackBanner = useMemo(
    () => (data.demo ? null : oauthCallbackBanner(locationSearch)),
    [data.demo, locationSearch],
  );
  const effectiveSyncError = syncError || (syncNotice ? '' : (callbackBanner?.error ?? ''));
  const effectiveSyncNotice = syncNotice || (syncError ? '' : (callbackBanner?.notice ?? ''));

  const openConflicts = useMemo(() => {
    if (!connections) return [] as CalendarConflict[];
    return connections.oauth.flatMap((entry) => entry.conflicts);
  }, [connections]);

  function refreshConnections() {
    setSyncTick((value) => value + 1);
  }

  async function startOAuthConnect(provider: OAuthCalendarProvider) {
    if (data.demo) return;
    setSyncBusy(`connect:${provider}`);
    setSyncError('');
    setSyncNotice('');
    try {
      const result = await fetchJson<{ authorizeUrl: string }>('/api/calendar/oauth/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider, timeZone: safeZone }),
      });
      window.location.assign(result.authorizeUrl);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Could not start calendar sign-in.');
      setSyncBusy(null);
    }
  }

  async function runProviderSync(
    provider: OAuthCalendarProvider,
    conflict?: { key: string; resolution: 'push_studio' | 'keep_remote' },
  ) {
    if (data.demo) return;
    setSyncBusy(conflict ? `resolve:${provider}:${conflict.key}` : `sync:${provider}`);
    setSyncError('');
    setSyncNotice('');
    try {
      const summary = await fetchJson<CalendarSyncSummary>('/api/calendar/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider,
          timeZone: safeZone,
          ...(conflict ? { conflictKey: conflict.key, resolution: conflict.resolution } : {}),
        }),
      });
      if (conflict) {
        setSyncNotice(
          conflict.resolution === 'push_studio'
            ? `Pushed studio schedule to ${providerLabel(provider)}.`
            : `Kept the ${providerLabel(provider)} edit. Geez Squad was not changed.`,
        );
      } else {
        const conflictNote =
          summary.conflicts.length > 0
            ? ` · ${summary.conflicts.length} conflict${summary.conflicts.length === 1 ? '' : 's'} need review`
            : '';
        setSyncNotice(
          `${providerLabel(provider)} synced: ${summary.created} added, ${summary.updated} updated, ${summary.deleted} removed${conflictNote}.`,
        );
      }
      refreshConnections();
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Calendar sync failed.');
      refreshConnections();
    } finally {
      setSyncBusy(null);
    }
  }

  async function disconnectProvider(provider: CalendarProvider) {
    if (data.demo) return;
    setSyncBusy(`disconnect:${provider}`);
    setSyncError('');
    setSyncNotice('');
    try {
      await fetchJson('/api/calendar/disconnect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider }),
      });
      if (provider === 'apple') setAppleUrls(null);
      setSyncNotice(`${providerLabel(provider)} disconnected.`);
      refreshConnections();
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Could not disconnect calendar.');
    } finally {
      setSyncBusy(null);
    }
  }

  async function manageAppleFeed(action: 'create' | 'rotate' | 'revoke') {
    if (data.demo) return;
    setSyncBusy(`apple:${action}`);
    setSyncError('');
    setSyncNotice('');
    setCopiedField(null);
    try {
      const result = await fetchJson<
        { revoked: true } | { revoked: false; feedUrl: string; webcalUrl: string }
      >('/api/calendar/ics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, timeZone: safeZone }),
      });
      if (result.revoked) {
        setAppleUrls(null);
        setSyncNotice('Apple Calendar subscription link revoked.');
      } else {
        setAppleUrls({ feedUrl: result.feedUrl, webcalUrl: result.webcalUrl });
        setSyncNotice(
          action === 'rotate'
            ? 'New subscription link created. Previous link no longer works.'
            : 'Subscription link created. Copy it now — it is shown once for security.',
        );
      }
      refreshConnections();
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Could not update Apple Calendar link.');
    } finally {
      setSyncBusy(null);
    }
  }

  async function copyAppleUrl(kind: 'https' | 'webcal', value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(kind);
      setTimeout(() => setCopiedField((current) => (current === kind ? null : current)), 2000);
    } catch {
      setSyncError('Copy failed. Select the link text and copy it manually.');
    }
  }

  function refresh() {
    setClockMs(Date.now());
    setReloadTick((value) => value + 1);
  }

  function moveWeek(delta: number) {
    setSelectedWeek(shiftWeek(weekAnchor, delta));
    setSelectedDay(null);
    setActionError('');
    setNotice('');
  }

  async function exportCalendar(scope: 'week' | 'event', event?: CalendarEvent) {
    setActionError('');
    setNotice('');
    const actionKey = event ? `export:${event.key}` : 'export:week';
    setBusyKey(actionKey);
    try {
      if (data.demo) {
        const list = event
          ? [event]
          : allWeekEvents.filter((item) => kindFilter === 'all' || item.kind === kindFilter);
        const ics = buildCalendarIcs(list, {
          calendarName: event ? `Geez Squad: ${event.title}` : `Geez Squad (${weekStart})`,
          timeZone: safeZone,
        });
        const filename = calendarExportFilename(scope, event ? event.title : weekStart);
        triggerBlobDownload(filename, ics, 'text/calendar;charset=utf-8');
        setNotice(
          event ? `Exported "${event.title}" (.ics).` : `Exported ${list.length} events (.ics).`,
        );
        return;
      }
      const query = new URLSearchParams({ tz: safeZone });
      if (event) {
        query.set('event', event.key);
      } else {
        query.set('week', weekStart);
        query.set('kind', kindFilter);
      }
      const response = await fetch(`/api/calendar/export?${query.toString()}`, {
        cache: 'no-store',
        headers: { 'X-Coaching-Client': '2' },
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(payload?.error || 'Calendar export failed. Please retry.');
      }
      const blob = await response.blob();
      const fallback = calendarExportFilename(scope, event ? event.title : weekStart);
      triggerBlobDownload(
        downloadFilenameFromResponse(response, fallback),
        blob,
        'text/calendar;charset=utf-8',
      );
      setNotice(event ? `Exported "${event.title}" (.ics).` : `Exported weekly calendar (.ics).`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Calendar export failed.');
    } finally {
      setBusyKey(null);
    }
  }

  async function runBookingAction(event: CalendarEvent, action: 'book' | 'waitlist' | 'cancel') {
    if (data.demo) {
      setNotice('Demo preview: sign in to save studio bookings.');
      return;
    }
    setBusyKey(event.key);
    setActionError('');
    setNotice('');
    try {
      await fetchJson('/api/my-bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ classId: event.id, action }),
      });
      setNotice(
        action === 'book'
          ? `Place confirmed for "${event.title}".`
          : action === 'waitlist'
            ? `Added to the waitlist for "${event.title}".`
            : `Cancelled your booking for "${event.title}".`,
      );
      refresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Booking change failed.');
    } finally {
      setBusyKey(null);
    }
  }

  async function runManageAction(event: CalendarEvent, action: 'complete' | 'cancel') {
    if (data.demo) {
      setNotice('Demo preview: sign in to change scheduled sessions.');
      setConfirmTarget(null);
      return;
    }
    setBusyKey(event.key);
    setActionError('');
    setNotice('');
    try {
      if (event.kind === 'online') {
        await apiCommand({ action: 'classControl', id: event.id, control: action });
        setNotice(
          action === 'cancel' ? `Cancelled "${event.title}".` : `Updated "${event.title}".`,
        );
      } else {
        await fetchJson('/api/studio-team/classes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ classId: event.id, action }),
        });
        setNotice(
          action === 'cancel'
            ? `Cancelled studio class "${event.title}".`
            : `Marked "${event.title}" complete.`,
        );
      }
      setConfirmTarget(null);
      refresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'This change could not be saved.');
      setConfirmTarget(null);
    } finally {
      setBusyKey(null);
    }
  }

  async function openOnlineEdit(event: CalendarEvent) {
    if (data.demo) {
      setNotice('Demo preview: sign in to edit live sessions.');
      return;
    }
    setBusyKey(`edit:${event.key}`);
    setActionError('');
    setEditError('');
    try {
      const fresh = await fetchJson<WorkspaceData>('/api/workspace');
      const session = fresh.classes.find((item) => item.id === event.id);
      if (!session || session.status !== 'scheduled' || !session.permissions?.canManage) {
        throw new Error('This session is no longer editable. Refresh and try again.');
      }
      setEditTarget({ workspace: fresh, session });
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Could not open this session for editing.',
      );
    } finally {
      setBusyKey(null);
    }
  }

  async function submitOnlineEdit(payload: Record<string, unknown>) {
    setBusyKey('save:edit');
    setEditError('');
    try {
      await apiCommand(payload);
      setEditTarget(null);
      setNotice('Live session updated. Re-export your .ics file to update external calendars.');
      refresh();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Changes could not be saved.');
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <section className={s.agenda} aria-labelledby="week-agenda-heading">
      <div className={s.header}>
        <div className={s.heading}>
          <span className={s.eyebrow}>Unified schedule</span>
          <h2 id="week-agenda-heading">Weekly agenda</h2>
          <p className={s.meta}>
            <span>{formatWeekRangeLabel(days)}</span>
            <span aria-hidden="true">·</span>
            <span>{safeZone}</span>
            {data.demo && <span className={s.badge}>Demo preview</span>}
          </p>
        </div>

        <div className={s.controls}>
          <div className={s.navGroup} role="group" aria-label="Week selector">
            <button
              type="button"
              className={`${s.controlBtn} ${s.iconControl}`}
              aria-label="Previous week"
              onClick={() => moveWeek(-1)}
            >
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={s.controlBtn}
              onClick={() => {
                setSelectedWeek(null);
                setSelectedDay(null);
                setActionError('');
              }}
            >
              This week
            </button>
            <button
              type="button"
              className={`${s.controlBtn} ${s.iconControl}`}
              aria-label="Next week"
              onClick={() => moveWeek(1)}
            >
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            className={`${s.controlBtn} ${s.exportBtn}`}
            disabled={loading || busyKey === 'export:week' || filteredEvents.length === 0}
            onClick={() => void exportCalendar('week')}
          >
            <Download size={16} aria-hidden="true" />
            {busyKey === 'export:week' ? 'Exporting…' : 'Export week (.ics)'}
          </button>
        </div>
      </div>

      <div className={s.toolbar}>
        <div className={s.filterGroup} role="group" aria-label="Session type filter">
          {(
            [
              ['all', 'All'],
              ['online', 'Online'],
              ['physical', 'Studio'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={s.filterBtn}
              aria-pressed={kindFilter === value}
              onClick={() => setKindFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className={s.filterGroup} role="group" aria-label="Status filter">
          {(
            [
              ['all', 'All statuses'],
              ['active', 'Live & scheduled'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={s.filterBtn}
              aria-pressed={statusFilter === value}
              onClick={() => setStatusFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>

        <p className={s.summary} role="status">
          <span>
            {loading
              ? 'Loading…'
              : `${filteredEvents.length} ${filteredEvents.length === 1 ? 'session' : 'sessions'} · ${onlineCount} online · ${physicalCount} studio`}
          </span>
          {!loading && conflictCount > 0 && (
            <span className={s.conflictSummary}>
              <AlertTriangle size={13} aria-hidden="true" />
              {conflictCount} {conflictCount === 1 ? 'conflict' : 'conflicts'}
            </span>
          )}
        </p>
      </div>

      <div className={s.weekStrip} role="group" aria-label="Days of the week">
        {groupedAll.map(({ day, events }) => {
          const hasOnline = events.some((event) => event.kind === 'online');
          const hasPhysical = events.some((event) => event.kind === 'physical');
          const hasConflict = events.some((event) => collisions.has(event.key));
          const isToday = day === todayKey;
          const pressed = selectedDay === day;
          const countLabel =
            events.length === 0
              ? 'no sessions'
              : `${events.length} ${events.length === 1 ? 'session' : 'sessions'}`;
          return (
            <button
              key={day}
              type="button"
              className={s.dayPill}
              data-today={isToday ? 'true' : undefined}
              aria-pressed={pressed}
              aria-label={`${formatDayHeading(day)}${isToday ? ' (today)' : ''}: ${countLabel}${hasConflict ? ', has conflict' : ''}`}
              onClick={() => setSelectedDay((current) => (current === day ? null : day))}
            >
              <span className={s.dayWeekday}>{formatWeekdayShort(day)}</span>
              <span className={s.dayNumber}>{Number(day.slice(8, 10))}</span>
              <span className={s.dots} aria-hidden="true">
                {hasOnline && <span className={`${s.dot} ${s.dotOnline}`} />}
                {hasPhysical && <span className={`${s.dot} ${s.dotPhysical}`} />}
                {hasConflict && <span className={`${s.dot} ${s.dotConflict}`} />}
              </span>
            </button>
          );
        })}
      </div>

      {selectedDay && (
        <div className={`${s.banner} ${s.bannerInfo}`}>
          <span className={s.bannerContent}>
            <CalendarDays size={15} aria-hidden="true" />
            Showing {formatDayHeading(selectedDay)}
          </span>
          <button type="button" className={s.clearDayBtn} onClick={() => setSelectedDay(null)}>
            Show full week
          </button>
        </div>
      )}

      {!loading && conflictCount > 0 && (
        <p className={`${s.banner} ${s.bannerConflict}`} role="alert">
          <span className={s.bannerContent}>
            <AlertTriangle size={16} aria-hidden="true" />
            {conflictCount} {conflictCount === 1 ? 'session has' : 'sessions have'} an overlapping
            host, room, or personal booking this week.
          </span>
        </p>
      )}

      {truncated && (
        <p className={`${s.banner} ${s.bannerInfo}`} role="status">
          Showing the first 200 sessions per source for this week. Filter by Online or Studio or
          move to another week to narrow results.
        </p>
      )}

      {loadError && (
        <div className={`${s.banner} ${s.bannerError}`} role="alert">
          <span>{loadError}</span>
          <button type="button" className={s.actionBtn} onClick={refresh}>
            Retry
          </button>
        </div>
      )}

      {actionError && (
        <p className={`${s.banner} ${s.bannerError}`} role="alert">
          {actionError}
        </p>
      )}

      {notice && (
        <p className={`${s.banner} ${s.bannerInfo}`} role="status">
          {notice}
        </p>
      )}

      {loading ? (
        <p className={s.loading} role="status">
          Loading weekly schedule…
        </p>
      ) : visibleGroups.length === 0 ||
        visibleGroups.every((group) => group.events.length === 0) ? (
        <EmptyState
          title={
            selectedDay
              ? `Nothing on ${formatDayHeading(selectedDay)}`
              : 'Nothing scheduled this week'
          }
          text={
            selectedDay
              ? 'Choose another day or show the full week to check upcoming classes and live sessions.'
              : 'Use the arrows above to browse another week.'
          }
          action={
            selectedDay ? (
              <button type="button" className="button outline" onClick={() => setSelectedDay(null)}>
                Show full week
              </button>
            ) : coach ? (
              <Link
                className="button dark"
                href={data.demo ? '/demo?view=sessions' : '/app?view=sessions'}
              >
                Open Live sessions
                <ArrowUpRight size={16} aria-hidden="true" />
              </Link>
            ) : (
              <Link
                className="button outline"
                href={data.demo ? '/demo?view=classes' : '/app?view=benefits'}
              >
                Browse studio classes
                <ArrowUpRight size={16} aria-hidden="true" />
              </Link>
            )
          }
        />
      ) : (
        <div className={s.dayList}>
          {visibleGroups.map(({ day, events }) => {
            if (!events.length) return null;
            return (
              <div className={s.daySection} key={day}>
                <h3 className={s.dayHeading}>
                  <span>{formatDayHeading(day)}</span>
                  {day === todayKey && <span className={s.todayTag}>Today</span>}
                </h3>
                <div className={s.eventList}>
                  {events.map((event) => {
                    const range = eventRangeInZone(event, safeZone);
                    const eventConflicts = collisions.get(event.key) ?? [];
                    const isBusy =
                      busyKey === event.key ||
                      busyKey === `export:${event.key}` ||
                      busyKey === `edit:${event.key}`;
                    const mineLabel = viewerBadgeText(event);
                    const startMs = Date.parse(event.startsAt);
                    const isFuture = Number.isFinite(startMs) && startMs > clockMs;
                    const isStartedOrPast = Number.isFinite(startMs) && startMs <= clockMs;
                    const isFull = event.bookedCount >= event.capacity;
                    const bookedEntries = event.roster?.filter((r) => r.status === 'booked') ?? [];
                    const waitingEntries = sortWaitlistQueue(
                      event.roster?.filter((r) => r.status === 'waitlisted') ?? [],
                    );

                    return (
                      <article
                        key={`${day}:${event.key}`}
                        className={s.eventCard}
                        data-kind={event.kind}
                        data-status={event.status}
                        data-conflict={eventConflicts.length > 0 ? 'true' : undefined}
                      >
                        <div className={s.timeCol}>
                          <span className={s.localTime}>
                            {range.localRange}
                            {range.crossesMidnight ? ' (+1d)' : ''}
                          </span>
                          {range.studioRange && (
                            <span className={s.studioTime}>Studio: {range.studioRange}</span>
                          )}
                          <span className={s.duration}>{event.duration} min</span>
                        </div>

                        <div className={s.bodyCol}>
                          <div className={s.badges}>
                            <span
                              className={`${s.badge} ${event.kind === 'online' ? s.badgeOnline : s.badgePhysical}`}
                            >
                              {event.kind === 'online' ? (
                                <Video size={11} aria-hidden="true" />
                              ) : (
                                <MapPin size={11} aria-hidden="true" />
                              )}
                              {event.kind === 'online' ? 'Online' : 'Studio'}
                            </span>
                            <span
                              className={`${s.badge} ${
                                event.status === 'live'
                                  ? s.badgeLive
                                  : event.status === 'cancelled'
                                    ? s.badgeCancelled
                                    : ''
                              }`}
                            >
                              {event.status[0].toUpperCase() + event.status.slice(1)}
                            </span>
                            {mineLabel && (
                              <span className={`${s.badge} ${s.badgeMine}`}>{mineLabel}</span>
                            )}
                            {eventConflicts.map((conflict, index) => (
                              <span
                                key={`${conflict.withKey}:${conflict.kind}:${index}`}
                                className={`${s.badge} ${s.badgeConflict}`}
                              >
                                <AlertTriangle size={11} aria-hidden="true" />
                                {conflict.label}
                              </span>
                            ))}
                          </div>

                          <h4 className={s.eventTitle}>{event.title}</h4>

                          <p className={s.eventMeta}>
                            <span>With {event.hostName}</span>
                            <span className={s.eventMetaItem}>
                              <MapPin size={12} aria-hidden="true" />
                              {event.location}
                            </span>
                            <span className={s.eventMetaItem}>
                              <Users size={12} aria-hidden="true" />
                              {event.bookedCount}/{event.capacity}
                              {event.kind === 'physical' ? ' booked' : ' enrolled'}
                              {event.waitlistCount > 0 ? ` · ${event.waitlistCount} waiting` : ''}
                            </span>
                          </p>

                          {event.kind === 'physical' &&
                            !event.canManage &&
                            event.status === 'scheduled' &&
                            isFuture &&
                            event.viewerStatus !== 'booked' &&
                            event.viewerStatus !== 'waitlisted' &&
                            !event.eligibleToBook && (
                              <p className={s.hint}>
                                An active membership on the class date is required to book.
                              </p>
                            )}

                          {event.roster && event.roster.length > 0 && (
                            <details className={s.roster}>
                              <summary>
                                Roster · {bookedEntries.length}{' '}
                                {event.kind === 'physical' ? 'booked' : 'enrolled'}
                                {waitingEntries.length > 0
                                  ? ` · ${waitingEntries.length} waiting`
                                  : ''}
                              </summary>
                              <ul className={s.rosterList}>
                                {bookedEntries.map((entry) => (
                                  <li key={entry.id}>{entry.name}</li>
                                ))}
                                {waitingEntries.map((entry, idx) => (
                                  <li key={entry.id}>
                                    <span className={s.rosterWaitlist}>Waitlist #{idx + 1}</span>
                                    <span>{entry.name}</span>
                                  </li>
                                ))}
                              </ul>
                            </details>
                          )}
                        </div>

                        <div className={s.actionsCol}>
                          {event.kind === 'online' &&
                            event.canOpenRoom &&
                            (event.status === 'live' || event.status === 'scheduled') &&
                            !data.demo && (
                              <Link
                                className={`${s.actionBtn} ${s.actionPrimary}`}
                                href={`/studio/${encodeURIComponent(event.id)}`}
                              >
                                {event.status === 'live' && !event.canManage
                                  ? 'Join session'
                                  : 'Open studio'}
                                <ArrowUpRight size={14} aria-hidden="true" />
                              </Link>
                            )}

                          {event.kind === 'online' &&
                            event.canManage &&
                            event.status === 'scheduled' && (
                              <>
                                <button
                                  type="button"
                                  className={s.actionBtn}
                                  disabled={isBusy}
                                  onClick={() => void openOnlineEdit(event)}
                                >
                                  <Pencil size={13} aria-hidden="true" />
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  className={`${s.actionBtn} ${s.actionDanger}`}
                                  disabled={isBusy}
                                  onClick={() => setConfirmTarget({ event, action: 'cancel' })}
                                >
                                  Cancel
                                </button>
                              </>
                            )}

                          {event.kind === 'physical' &&
                            !event.canManage &&
                            event.status === 'scheduled' &&
                            isFuture && (
                              <button
                                type="button"
                                className={`${s.actionBtn} ${
                                  event.viewerStatus === 'booked' ||
                                  event.viewerStatus === 'waitlisted'
                                    ? ''
                                    : s.actionPrimary
                                }`}
                                disabled={
                                  isBusy ||
                                  (event.viewerStatus !== 'booked' &&
                                    event.viewerStatus !== 'waitlisted' &&
                                    !event.eligibleToBook)
                                }
                                onClick={() =>
                                  void runBookingAction(
                                    event,
                                    event.viewerStatus === 'booked' ||
                                      event.viewerStatus === 'waitlisted'
                                      ? 'cancel'
                                      : isFull
                                        ? 'waitlist'
                                        : 'book',
                                  )
                                }
                              >
                                {event.viewerStatus === 'waitlisted'
                                  ? 'Leave waitlist'
                                  : event.viewerStatus === 'booked'
                                    ? 'Cancel booking'
                                    : isFull
                                      ? 'Join waitlist'
                                      : 'Book place'}
                              </button>
                            )}

                          {event.kind === 'physical' &&
                            event.canManage &&
                            event.status === 'scheduled' && (
                              <>
                                <button
                                  type="button"
                                  className={s.actionBtn}
                                  disabled={isBusy || !isStartedOrPast}
                                  onClick={() => void runManageAction(event, 'complete')}
                                >
                                  Mark complete
                                </button>
                                <button
                                  type="button"
                                  className={`${s.actionBtn} ${s.actionDanger}`}
                                  disabled={isBusy}
                                  onClick={() => setConfirmTarget({ event, action: 'cancel' })}
                                >
                                  Cancel
                                </button>
                                <Link
                                  className={s.actionBtn}
                                  href={data.demo ? '/demo?view=classes' : '/app?view=classes'}
                                >
                                  Manage
                                </Link>
                              </>
                            )}

                          <button
                            type="button"
                            className={s.actionBtn}
                            aria-label={`Export ${event.title} to calendar`}
                            disabled={busyKey === `export:${event.key}`}
                            onClick={() => void exportCalendar('event', event)}
                          >
                            <Download size={13} aria-hidden="true" />
                            .ics
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <p className={s.footnote}>
        Exports download standard .ics files with stable event IDs, so re-exporting after a
        reschedule or cancellation updates existing entries instead of duplicating them.
      </p>

      <details className={s.syncPanel} open={openConflicts.length > 0 || Boolean(appleUrls)}>
        <summary className={s.syncSummary}>
          <span className={s.syncSummaryTitle}>
            <Link2 size={15} aria-hidden="true" />
            Calendar sync
          </span>
          <span className={s.syncSummaryMeta}>
            Google, Outlook &amp; Apple (.ics)
            {openConflicts.length > 0 && (
              <span className={`${s.badge} ${s.badgeConflict}`}>
                <AlertTriangle size={11} aria-hidden="true" />
                {openConflicts.length} {openConflicts.length === 1 ? 'conflict' : 'conflicts'}
              </span>
            )}
          </span>
        </summary>

        <div className={s.syncBody}>
          <p className={s.syncLead}>
            Syncs only sessions you are committed to (hosting, enrolled, or booked) plus
            cancellations. External calendar edits never silently overwrite studio schedules.
          </p>

          {data.demo && (
            <p className={`${s.banner} ${s.bannerInfo}`}>
              Demo preview: sign in to connect Google Calendar, Outlook, or a revocable Apple ICS
              subscription link.
            </p>
          )}

          {!data.demo && effectiveSyncError && (
            <p className={`${s.banner} ${s.bannerError}`} role="alert">
              {effectiveSyncError}
            </p>
          )}

          {!data.demo && effectiveSyncNotice && (
            <p className={`${s.banner} ${s.bannerInfo}`} role="status">
              {effectiveSyncNotice}
            </p>
          )}

          {!data.demo && !connections && <p className={s.hint}>Loading calendar connections…</p>}

          {!data.demo && connections && (
            <>
              <div className={s.providerList}>
                {connections.oauth.map((entry) => {
                  const label = providerLabel(entry.provider);
                  const isBusy =
                    syncBusy === `connect:${entry.provider}` ||
                    syncBusy === `sync:${entry.provider}` ||
                    syncBusy === `disconnect:${entry.provider}`;
                  return (
                    <div key={entry.provider} className={s.providerRow}>
                      <div className={s.providerInfo}>
                        <div className={s.providerHead}>
                          <strong className={s.providerName}>{label}</strong>
                          <span
                            className={`${s.badge} ${
                              entry.needsReconnect || entry.conflicts.length > 0
                                ? s.badgeConflict
                                : entry.connected
                                  ? s.badgeOnline
                                  : ''
                            }`}
                          >
                            {!entry.configured
                              ? 'Not configured'
                              : entry.needsReconnect
                                ? 'Reconnect needed'
                                : entry.conflicts.length > 0
                                  ? `${entry.conflicts.length} conflict${entry.conflicts.length === 1 ? '' : 's'}`
                                  : entry.connected
                                    ? 'Connected'
                                    : 'Disconnected'}
                          </span>
                        </div>
                        <p className={s.providerMeta}>
                          {entry.connected ? (
                            <>
                              {entry.accountHint ? `${entry.accountHint} · ` : ''}
                              {entry.syncedCount} synced · {formatSyncTimestamp(entry.lastSyncedAt)}
                            </>
                          ) : entry.configured ? (
                            'OAuth 2.0 PKCE sync for committed events and cancellations.'
                          ) : (
                            'Add provider OAuth credentials on the server to enable sync.'
                          )}
                        </p>
                        {entry.lastError && <p className={s.providerError}>{entry.lastError}</p>}
                      </div>

                      <div className={s.providerActions}>
                        {!entry.connected || entry.needsReconnect ? (
                          <button
                            type="button"
                            className={`${s.actionBtn} ${s.actionPrimary}`}
                            disabled={!entry.configured || isBusy}
                            onClick={() => void startOAuthConnect(entry.provider)}
                          >
                            {entry.needsReconnect ? 'Reconnect' : 'Connect'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className={`${s.actionBtn} ${s.actionPrimary}`}
                            disabled={!entry.configured || isBusy}
                            onClick={() => void runProviderSync(entry.provider)}
                          >
                            <RefreshCw size={13} aria-hidden="true" />
                            {syncBusy === `sync:${entry.provider}` ? 'Syncing…' : 'Sync now'}
                          </button>
                        )}
                        {entry.connected && (
                          <button
                            type="button"
                            className={`${s.actionBtn} ${s.actionDanger}`}
                            disabled={isBusy}
                            onClick={() => void disconnectProvider(entry.provider)}
                          >
                            Disconnect
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}

                <div className={s.providerRow}>
                  <div className={s.providerInfo}>
                    <div className={s.providerHead}>
                      <strong className={s.providerName}>Apple Calendar (.ics feed)</strong>
                      <span
                        className={`${s.badge} ${connections.apple.connected ? s.badgeOnline : ''}`}
                      >
                        {!connections.apple.configured
                          ? 'Not configured'
                          : connections.apple.connected
                            ? 'Active link'
                            : 'No link'}
                      </span>
                    </div>
                    <p className={s.providerMeta}>
                      {connections.apple.connected
                        ? `Read-only revocable feed · Updated ${formatSyncTimestamp(connections.apple.lastRotatedAt)} · ${connections.apple.fetchCount} refreshes`
                        : 'Private read-only subscription URL for Apple Calendar and iCloud.'}
                    </p>
                  </div>

                  <div className={s.providerActions}>
                    {!connections.apple.connected ? (
                      <button
                        type="button"
                        className={`${s.actionBtn} ${s.actionPrimary}`}
                        disabled={!connections.apple.configured || syncBusy === 'apple:create'}
                        onClick={() => void manageAppleFeed('create')}
                      >
                        Create link
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          className={s.actionBtn}
                          disabled={!connections.apple.configured || syncBusy === 'apple:rotate'}
                          onClick={() => void manageAppleFeed('rotate')}
                        >
                          <RefreshCw size={13} aria-hidden="true" />
                          Rotate
                        </button>
                        <button
                          type="button"
                          className={`${s.actionBtn} ${s.actionDanger}`}
                          disabled={syncBusy === 'apple:revoke'}
                          onClick={() => void manageAppleFeed('revoke')}
                        >
                          <Trash2 size={13} aria-hidden="true" />
                          Revoke
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {appleUrls && (
                <div className={s.feedBox} role="region" aria-label="Apple Calendar feed link">
                  <p className={s.feedWarn}>
                    Save this private link now — it is shown once and never stored in plain text.
                    Rotating or revoking invalidates it immediately.
                  </p>
                  <div className={s.feedRow}>
                    <label htmlFor="apple-ics-https" className={s.feedLabel}>
                      HTTPS URL
                    </label>
                    <input
                      id="apple-ics-https"
                      className={s.feedInput}
                      type="text"
                      readOnly
                      value={appleUrls.feedUrl}
                      onFocus={(event) => event.currentTarget.select()}
                    />
                    <button
                      type="button"
                      className={s.actionBtn}
                      onClick={() => void copyAppleUrl('https', appleUrls.feedUrl)}
                    >
                      <Copy size={13} aria-hidden="true" />
                      {copiedField === 'https' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  {appleUrls.webcalUrl !== appleUrls.feedUrl && (
                    <div className={s.feedRow}>
                      <label htmlFor="apple-ics-webcal" className={s.feedLabel}>
                        Apple link
                      </label>
                      <input
                        id="apple-ics-webcal"
                        className={s.feedInput}
                        type="text"
                        readOnly
                        value={appleUrls.webcalUrl}
                        onFocus={(event) => event.currentTarget.select()}
                      />
                      <button
                        type="button"
                        className={s.actionBtn}
                        onClick={() => void copyAppleUrl('webcal', appleUrls.webcalUrl)}
                      >
                        <Copy size={13} aria-hidden="true" />
                        {copiedField === 'webcal' ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {openConflicts.length > 0 && (
                <div
                  className={s.conflictList}
                  role="region"
                  aria-label="Remote calendar conflicts"
                >
                  <h3 className={s.conflictHeading}>
                    <AlertTriangle size={15} aria-hidden="true" />
                    Remote calendar conflicts ({openConflicts.length})
                  </h3>
                  {openConflicts.map((conflict) => {
                    const busy = syncBusy === `resolve:${conflict.provider}:${conflict.eventKey}`;
                    return (
                      <article
                        key={`${conflict.provider}:${conflict.eventKey}`}
                        className={s.conflictCard}
                      >
                        <div className={s.conflictBody}>
                          <div className={s.badges}>
                            <span className={`${s.badge} ${s.badgeConflict}`}>
                              {providerLabel(conflict.provider)}
                            </span>
                            <span className={s.badge}>{conflict.kind.replace('_', ' ')}</span>
                          </div>
                          <strong className={s.eventTitle}>{conflict.studioTitle}</strong>
                          <p className={s.hint}>{conflict.message}</p>
                          <p className={s.eventMeta}>
                            <span>Studio: {formatSyncTimestamp(conflict.studioStartsAt)}</span>
                            <span>
                              Calendar:{' '}
                              {conflict.remoteStartsAt
                                ? formatSyncTimestamp(conflict.remoteStartsAt)
                                : (conflict.remoteStatus ?? 'Deleted')}
                            </span>
                          </p>
                        </div>
                        <div className={s.providerActions}>
                          <button
                            type="button"
                            className={`${s.actionBtn} ${s.actionPrimary}`}
                            disabled={busy}
                            onClick={() =>
                              void runProviderSync(conflict.provider, {
                                key: conflict.eventKey,
                                resolution: 'push_studio',
                              })
                            }
                          >
                            Push studio version
                          </button>
                          <button
                            type="button"
                            className={s.actionBtn}
                            disabled={busy}
                            onClick={() =>
                              void runProviderSync(conflict.provider, {
                                key: conflict.eventKey,
                                resolution: 'keep_remote',
                              })
                            }
                          >
                            Keep calendar version
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </details>

      {confirmTarget && (
        <Modal
          title={
            confirmTarget.event.kind === 'online' ? 'Cancel live session?' : 'Cancel studio class?'
          }
          onClose={() => {
            if (!busyKey) setConfirmTarget(null);
          }}
        >
          <div className={s.confirmBody}>
            <p>
              {confirmTarget.event.kind === 'online'
                ? `Cancel "${confirmTarget.event.title}"? Enrolled trainees will no longer be able to join, and re-exporting .ics will mark the event cancelled.`
                : `Cancel "${confirmTarget.event.title}" and release all booked and waitlisted seats?`}
            </p>
            <div className={s.confirmActions}>
              <button
                type="button"
                className="button outline"
                disabled={Boolean(busyKey)}
                onClick={() => setConfirmTarget(null)}
              >
                Keep scheduled
              </button>
              <button
                type="button"
                className="button danger"
                disabled={Boolean(busyKey)}
                onClick={() => void runManageAction(confirmTarget.event, confirmTarget.action)}
              >
                {busyKey ? 'Cancelling…' : 'Confirm cancel'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {editTarget && (
        <Modal
          title={`Edit ${editTarget.session.title}`}
          wide
          onClose={() => {
            if (!busyKey) setEditTarget(null);
          }}
        >
          {editError && (
            <p className={`${s.banner} ${s.bannerError}`} role="alert">
              {editError}
            </p>
          )}
          <ScheduleForm
            data={editTarget.workspace}
            session={editTarget.session}
            busy={busyKey === 'save:edit'}
            onSubmit={(payload) => void submitOnlineEdit(payload)}
          />
        </Modal>
      )}
    </section>
  );
}
