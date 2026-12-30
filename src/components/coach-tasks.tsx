'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  Check,
  History,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { fetchJson } from '@/lib/client';
import {
  TASK_HISTORY_DAYS,
  TASK_HISTORY_WINDOW,
  TASK_MAX_FUTURE_DAYS,
  TASK_PRIORITIES,
  TASK_PRIORITY_LABELS,
  buildDailyHistory,
  buildTaskSuggestions,
  compareCompletedTasks,
  compareOpenTasks,
  validateTaskDueOn,
  type CoachTaskClient,
  type CoachTaskView,
  type CoachTasksResponse,
  type TaskPriority,
  type TaskSuggestion,
} from '@/lib/coach-tasks';
import { addDays, studioToday } from '@/lib/studio-operations';
import type { WorkspaceData } from '@/lib/types';
import { useToast } from './primitives/toast';
import { useTimeFormat } from './time-provider';
import { Avatar, EmptyState, SectionTitle } from './ui';
import styles from './coach-tasks.module.css';

type TabKey = 'open' | 'suggestions' | 'history';

const TABS: { key: TabKey; label: string }[] = [
  { key: 'open', label: 'Open' },
  { key: 'suggestions', label: 'Suggestions' },
  { key: 'history', label: 'History' },
];

const SOURCE_LABELS: Record<TaskSuggestion['source'], string> = {
  'check-in': 'Check-in',
  mobility: 'Mobility screen',
  plan: 'Workout plan',
  activity: 'Activity log',
};

function makeId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `task_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function demoClientsFromWorkspace(data: WorkspaceData): CoachTaskClient[] {
  return data.clients
    .map((client) => {
      const assignedAt = client.assignedAt ?? client.joinedAt;
      return {
        id: client.id,
        name: client.name,
        assignedAt,
        assignedOn: studioToday(new Date(assignedAt)),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

function buildDemoSuggestions(
  data: WorkspaceData,
  clients: CoachTaskClient[],
  existingTasks: CoachTaskView[],
): TaskSuggestion[] {
  const assignedPlans = new Set(data.assignments.map((item) => item.planId));
  const userPlans = new Set(
    data.assignments
      .filter(
        (item) => assignedPlans.has(item.planId) && data.plans.some((p) => p.id === item.planId),
      )
      .map((item) => item.userId),
  );
  return buildTaskSuggestions(
    clients.map((client) => {
      const assignedMs = Date.parse(client.assignedAt);
      const latestCheckIn =
        data.checkIns
          .filter(
            (entry) => entry.userId === client.id && Date.parse(entry.createdAt) >= assignedMs,
          )
          .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0] ?? null;
      const latestSet =
        data.workoutSets
          .filter(
            (set) =>
              set.userId === client.id &&
              (set.reps > 0 || set.holdMs > 0) &&
              Date.parse(set.startedAt) >= assignedMs,
          )
          .sort((a, b) => Date.parse(b.endedAt) - Date.parse(a.endedAt))[0] ?? null;
      return {
        userId: client.id,
        name: client.name,
        assignedAt: client.assignedAt,
        assignedOn: client.assignedOn,
        hasPlan: userPlans.has(client.id),
        latestCheckIn,
        lastWorkoutSetAt: latestSet?.endedAt ?? null,
        lastFloorSessionAt: null,
        latestMobility: null,
      };
    }),
    existingTasks,
  );
}

function priorityClass(priority: TaskPriority) {
  if (priority === 'high') return styles.priorityHigh;
  if (priority === 'low') return styles.priorityLow;
  return styles.priorityNormal;
}

/**
 * Coach follow-up tasks panel: add, prioritize, schedule due dates, edit, complete/reopen,
 * inspect daily history and promote evidence-backed suggestions from real records.
 * Strictly scoped server-side to active current primary assignments for the signed-in coach.
 */
export function CoachTasks({ data }: { data: WorkspaceData }) {
  const isCoach = data.permissions ? data.permissions.coach : data.user.role === 'coach';
  const toast = useToast();
  const { dateLabel, timeLabel } = useTimeFormat();
  const idPrefix = useId();
  const studioId = data.studio?.id ?? '';

  const [fallbackToday] = useState(() => studioToday());
  const [tab, setTab] = useState<TabKey>('open');
  const [historyDate, setHistoryDate] = useState(fallbackToday);
  const [loaded, setLoaded] = useState<CoachTasksResponse | null>(null);
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(!data.demo && isCoach);
  const [actionError, setActionError] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);

  // Local state used only in demo preview (never persists or calls the API).
  const [demoTasks, setDemoTasks] = useState<CoachTaskView[]>([]);

  // Add-task draft state.
  const [draftUserId, setDraftUserId] = useState('');
  const [draftTitle, setDraftTitle] = useState('');
  const [draftDueOn, setDraftDueOn] = useState(fallbackToday);
  const [draftPriority, setDraftPriority] = useState<TaskPriority>('normal');
  const pendingCreateRef = useRef<{ sig: string; id: string } | null>(null);
  const pendingSuggestionIdsRef = useRef<Map<string, string>>(new Map());

  // Inline edit draft state.
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDueOn, setEditDueOn] = useState(fallbackToday);
  const [editPriority, setEditPriority] = useState<TaskPriority>('normal');

  useEffect(() => {
    if (data.demo || !isCoach) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ date: historyDate });
    if (studioId) query.set('studioId', studioId);
    fetchJson<CoachTasksResponse>(`/api/coach-tasks?${query.toString()}`, {
      signal: controller.signal,
    })
      .then((result) => {
        setLoaded(result);
        setLoadError('');
        setLoading(false);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        setLoadError(
          error instanceof Error ? error.message : 'Follow-up tasks could not be loaded.',
        );
        setLoading(false);
      });
    return () => controller.abort();
  }, [data.demo, isCoach, studioId, historyDate, revision]);

  const today = data.demo ? fallbackToday : (loaded?.today ?? fallbackToday);
  const demoClients = useMemo(() => (data.demo ? demoClientsFromWorkspace(data) : []), [data]);
  const clients = useMemo(
    () => (data.demo ? demoClients : (loaded?.clients ?? [])),
    [data.demo, demoClients, loaded],
  );
  const clientsById = useMemo(
    () => new Map(clients.map((client) => [client.id, client])),
    [clients],
  );

  const openTasks = useMemo(() => {
    if (data.demo) return demoTasks.filter((task) => !task.completedAt).sort(compareOpenTasks);
    return loaded?.openTasks ?? [];
  }, [data.demo, demoTasks, loaded]);

  const completedTasks = useMemo(() => {
    if (data.demo)
      return demoTasks.filter((task) => !!task.completedAt).sort(compareCompletedTasks);
    return loaded?.completedTasks ?? [];
  }, [data.demo, demoTasks, loaded]);

  const history = useMemo(() => {
    if (data.demo)
      return buildDailyHistory(openTasks, completedTasks, historyDate, TASK_HISTORY_WINDOW);
    if (loaded?.date === historyDate) return loaded.history;
    return buildDailyHistory(openTasks, completedTasks, historyDate, TASK_HISTORY_WINDOW);
  }, [data.demo, openTasks, completedTasks, historyDate, loaded]);

  const suggestions = useMemo(() => {
    if (data.demo) return buildDemoSuggestions(data, demoClients, demoTasks);
    return loaded?.suggestions ?? [];
  }, [data, demoClients, demoTasks, loaded]);

  const activeUserId = clientsById.has(draftUserId) ? draftUserId : (clients[0]?.id ?? '');
  const activeClient = activeUserId ? (clientsById.get(activeUserId) ?? null) : null;
  const minDueForDraft = activeClient?.assignedOn ?? today;
  const maxDue = addDays(today, TASK_MAX_FUTURE_DAYS);
  const effectiveDraftDueOn = draftDueOn < minDueForDraft ? minDueForDraft : draftDueOn;
  const earliestHistoryDate = useMemo(() => {
    const windowMin = addDays(today, -TASK_HISTORY_DAYS);
    if (!clients.length) return windowMin;
    const earliestAssigned = clients.reduce(
      (min, client) => (client.assignedOn < min ? client.assignedOn : min),
      clients[0].assignedOn,
    );
    const clamped = earliestAssigned > windowMin ? earliestAssigned : windowMin;
    return clamped <= today ? clamped : today;
  }, [clients, today]);

  const overdueCount = openTasks.filter((task) => task.dueOn < today).length;
  const dueTodayCount = openTasks.filter((task) => task.dueOn === today).length;
  const actionableSuggestions = suggestions.filter((item) => !item.alreadyAdded).length;

  const refresh = useCallback(() => {
    if (data.demo) return;
    setLoading(true);
    setLoadError('');
    setRevision((n) => n + 1);
  }, [data.demo]);

  const postCommand = useCallback(
    async (body: Record<string, unknown>) => {
      return fetchJson<{ ok: true; duplicate?: boolean; task: CoachTaskView }>('/api/coach-tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(studioId ? { ...body, studioId } : body),
      });
    },
    [studioId],
  );

  const handleTraineeChange = (nextUserId: string) => {
    setDraftUserId(nextUserId);
    const nextClient = clientsById.get(nextUserId);
    if (nextClient && draftDueOn < nextClient.assignedOn) {
      setDraftDueOn(nextClient.assignedOn > today ? nextClient.assignedOn : today);
    }
  };

  const handleAddTask = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!activeClient) {
      setActionError('Assign a trainee before adding a follow-up.');
      return;
    }
    const title = draftTitle.trim();
    if (title.length < 2) {
      setActionError('Enter a short follow-up title.');
      return;
    }
    const dueError = validateTaskDueOn(effectiveDraftDueOn, activeClient.assignedOn, today);
    if (dueError) {
      setActionError(dueError);
      return;
    }
    setActionError('');
    if (data.demo) {
      const task: CoachTaskView = {
        id: makeId(),
        userId: activeClient.id,
        userName: activeClient.name,
        title,
        dueOn: effectiveDraftDueOn,
        priority: draftPriority,
        completedAt: null,
        createdAt: new Date().toISOString(),
      };
      setDemoTasks((prev) => [task, ...prev]);
      setDraftTitle('');
      setDraftPriority('normal');
      setTab('open');
      toast.show('Demo follow-up added (not saved).', 'info');
      return;
    }

    const sig = `${activeClient.id}|${title}|${effectiveDraftDueOn}|${draftPriority}`;
    const id = pendingCreateRef.current?.sig === sig ? pendingCreateRef.current.id : makeId();
    pendingCreateRef.current = { sig, id };
    setBusyKey('create');
    try {
      await postCommand({
        action: 'create',
        id,
        userId: activeClient.id,
        title,
        dueOn: effectiveDraftDueOn,
        priority: draftPriority,
      });
      pendingCreateRef.current = null;
      setDraftTitle('');
      setDraftPriority('normal');
      setTab('open');
      toast.show('Follow-up added.', 'success');
      setRevision((n) => n + 1);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not add follow-up.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleAddSuggestion = async (suggestion: TaskSuggestion) => {
    setActionError('');
    if (data.demo) {
      const task: CoachTaskView = {
        id: makeId(),
        userId: suggestion.userId,
        userName: suggestion.userName,
        title: suggestion.title,
        dueOn: suggestion.dueOn,
        priority: suggestion.priority,
        completedAt: null,
        createdAt: new Date().toISOString(),
      };
      setDemoTasks((prev) => [task, ...prev]);
      toast.show('Demo follow-up added (not saved).', 'info');
      return;
    }
    const existingId = pendingSuggestionIdsRef.current.get(suggestion.key);
    const id = existingId ?? makeId();
    pendingSuggestionIdsRef.current.set(suggestion.key, id);
    setBusyKey(`suggest:${suggestion.key}`);
    try {
      await postCommand({
        action: 'create',
        id,
        userId: suggestion.userId,
        title: suggestion.title,
        dueOn: suggestion.dueOn,
        priority: suggestion.priority,
      });
      pendingSuggestionIdsRef.current.delete(suggestion.key);
      toast.show('Follow-up added from suggestion.', 'success');
      setRevision((n) => n + 1);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not add suggested task.');
    } finally {
      setBusyKey(null);
    }
  };

  const startEdit = (task: CoachTaskView) => {
    setActionError('');
    setEditingId(task.id);
    setEditTitle(task.title);
    setEditDueOn(task.dueOn);
    setEditPriority(task.priority);
  };

  const handleSaveEdit = async (event: React.FormEvent, task: CoachTaskView) => {
    event.preventDefault();
    const title = editTitle.trim();
    if (title.length < 2) {
      setActionError('Enter a short follow-up title.');
      return;
    }
    const client = clientsById.get(task.userId);
    const dueError = validateTaskDueOn(editDueOn, client?.assignedOn ?? task.dueOn, today);
    if (dueError) {
      setActionError(dueError);
      return;
    }
    setActionError('');
    if (data.demo) {
      setDemoTasks((prev) =>
        prev.map((item) =>
          item.id === task.id ? { ...item, title, dueOn: editDueOn, priority: editPriority } : item,
        ),
      );
      setEditingId(null);
      toast.show('Demo follow-up updated (not saved).', 'info');
      return;
    }
    setBusyKey(`edit:${task.id}`);
    try {
      await postCommand({
        action: 'update',
        id: task.id,
        title,
        dueOn: editDueOn,
        priority: editPriority,
      });
      setEditingId(null);
      toast.show('Follow-up updated.', 'success');
      setRevision((n) => n + 1);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not update follow-up.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleComplete = async (task: CoachTaskView) => {
    setActionError('');
    if (data.demo) {
      const completedAt = new Date().toISOString();
      setDemoTasks((prev) =>
        prev.map((item) => (item.id === task.id ? { ...item, completedAt } : item)),
      );
      if (editingId === task.id) setEditingId(null);
      toast.show('Demo follow-up completed (not saved).', 'info');
      return;
    }
    setBusyKey(`complete:${task.id}`);
    try {
      await postCommand({ action: 'complete', id: task.id });
      if (editingId === task.id) setEditingId(null);
      toast.show('Follow-up completed.', 'success');
      setRevision((n) => n + 1);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not complete follow-up.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleReopen = async (task: CoachTaskView) => {
    setActionError('');
    if (data.demo) {
      setDemoTasks((prev) =>
        prev.map((item) => (item.id === task.id ? { ...item, completedAt: null } : item)),
      );
      toast.show('Demo follow-up reopened (not saved).', 'info');
      return;
    }
    setBusyKey(`reopen:${task.id}`);
    try {
      await postCommand({ action: 'reopen', id: task.id });
      toast.show('Follow-up reopened.', 'success');
      setRevision((n) => n + 1);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not reopen follow-up.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleTabKeyDown = (event: React.KeyboardEvent, index: number) => {
    let nextIndex = index;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % TABS.length;
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = TABS.length - 1;
    else return;
    event.preventDefault();
    setTab(TABS[nextIndex].key);
    const nextButton = document.getElementById(`${idPrefix}-tab-${TABS[nextIndex].key}`);
    nextButton?.focus();
  };

  const formatDay = (isoDate: string) => {
    if (isoDate === today) return `Today · ${dateLabel(`${isoDate}T12:00:00+05:30`)}`;
    if (isoDate === addDays(today, -1))
      return `Yesterday · ${dateLabel(`${isoDate}T12:00:00+05:30`)}`;
    return dateLabel(`${isoDate}T12:00:00+05:30`);
  };

  const dueBadge = (dueOn: string) => {
    if (dueOn < today)
      return { label: `Overdue · ${formatDay(dueOn)}`, className: styles.dueOverdue };
    if (dueOn === today) return { label: 'Due today', className: styles.dueToday };
    return { label: `Due ${formatDay(dueOn)}`, className: styles.dueUpcoming };
  };

  if (!isCoach) return null;

  return (
    <section className={`panel ${styles.panel}`} aria-labelledby={`${idPrefix}-heading`}>
      <SectionTitle
        title="Coach follow-ups"
        detail="Tasks and real-record prompts for your active primary trainees · India time"
        action={
          !data.demo ? (
            <div className={styles.headerActions}>
              <button
                type="button"
                className={`icon-button ${styles.iconControl}`}
                aria-label="Refresh follow-up tasks"
                onClick={refresh}
                disabled={loading}
              >
                <RefreshCw size={17} aria-hidden />
              </button>
            </div>
          ) : undefined
        }
      />

      {data.demo && (
        <p className={styles.demoNote} role="status">
          Demo preview — tasks stay in this view and are not saved to a studio.
        </p>
      )}

      <div className={styles.summary} role="status" aria-live="polite">
        <div className={styles.summaryMain}>
          <strong id={`${idPrefix}-heading`}>
            {loading && !loaded && !data.demo
              ? 'Loading follow-ups…'
              : `${openTasks.length} open ${openTasks.length === 1 ? 'follow-up' : 'follow-ups'}`}
          </strong>
          <span>
            {clients.length
              ? `Scoped to ${clients.length} active primary ${clients.length === 1 ? 'trainee' : 'trainees'}`
              : loading && !loaded && !data.demo
                ? 'Checking current assignments…'
                : 'No active primary trainees assigned'}
          </span>
        </div>
        <div className={styles.summaryStats}>
          {overdueCount > 0 && (
            <span className={`${styles.statPill} ${styles.statPillAlert}`}>
              <AlertTriangle size={14} aria-hidden />
              {overdueCount} overdue
            </span>
          )}
          {dueTodayCount > 0 && (
            <span className={`${styles.statPill} ${styles.statPillToday}`}>
              <CalendarDays size={14} aria-hidden />
              {dueTodayCount} due today
            </span>
          )}
          {actionableSuggestions > 0 && (
            <span className={styles.statPill}>
              <Sparkles size={14} aria-hidden />
              {actionableSuggestions} {actionableSuggestions === 1 ? 'suggestion' : 'suggestions'}
            </span>
          )}
        </div>
      </div>

      {loadError && (
        <div className={styles.errorBox} role="alert">
          <span>{loadError}</span>
          <button type="button" className={`button outline ${styles.actionBtn}`} onClick={refresh}>
            Retry
          </button>
        </div>
      )}

      {actionError && (
        <div className={styles.errorBox} role="alert">
          <span>{actionError}</span>
          <button
            type="button"
            className={`button outline ${styles.actionBtn}`}
            onClick={() => setActionError('')}
          >
            Dismiss
          </button>
        </div>
      )}

      {clients.length > 0 && (
        <form className={styles.addForm} onSubmit={handleAddTask} noValidate>
          <div className={styles.addGrid}>
            <label className={styles.field} htmlFor={`${idPrefix}-trainee`}>
              Trainee
              <select
                id={`${idPrefix}-trainee`}
                value={activeUserId}
                onChange={(event) => handleTraineeChange(event.target.value)}
                disabled={busyKey === 'create'}
              >
                {clients.map((client) => (
                  <option key={client.id} value={client.id}>
                    {client.name}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.field} htmlFor={`${idPrefix}-title`}>
              Follow-up
              <input
                id={`${idPrefix}-title`}
                type="text"
                maxLength={160}
                placeholder="Check knee comfort before Friday squats"
                value={draftTitle}
                onChange={(event) => setDraftTitle(event.target.value)}
                disabled={busyKey === 'create'}
              />
            </label>
            <label className={styles.field} htmlFor={`${idPrefix}-due`}>
              Due date
              <input
                id={`${idPrefix}-due`}
                type="date"
                min={minDueForDraft}
                max={maxDue}
                value={effectiveDraftDueOn}
                onChange={(event) => setDraftDueOn(event.target.value || minDueForDraft)}
                disabled={busyKey === 'create'}
              />
            </label>
            <label className={styles.field} htmlFor={`${idPrefix}-priority`}>
              Priority
              <select
                id={`${idPrefix}-priority`}
                value={draftPriority}
                onChange={(event) => setDraftPriority(event.target.value as TaskPriority)}
                disabled={busyKey === 'create'}
              >
                {TASK_PRIORITIES.map((priority) => (
                  <option key={priority} value={priority}>
                    {TASK_PRIORITY_LABELS[priority]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className={styles.addFooter}>
            <p className={styles.helperText}>
              {activeClient
                ? `Records and due dates start from assignment on ${formatDay(activeClient.assignedOn)}.`
                : 'Select a trainee to schedule a follow-up.'}
            </p>
            <button
              type="submit"
              className={`button dark ${styles.submitBtn}`}
              disabled={busyKey === 'create' || !activeClient}
            >
              <Plus size={16} aria-hidden />
              {busyKey === 'create' ? 'Adding…' : 'Add follow-up'}
            </button>
          </div>
        </form>
      )}

      {clients.length > 0 && (
        <div className={styles.tabs} role="tablist" aria-label="Coach follow-up views">
          {TABS.map((item, index) => {
            const selected = tab === item.key;
            const count =
              item.key === 'open'
                ? openTasks.length
                : item.key === 'suggestions'
                  ? actionableSuggestions
                  : completedTasks.length;
            return (
              <button
                key={item.key}
                id={`${idPrefix}-tab-${item.key}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={selected ? `${idPrefix}-panel-${item.key}` : undefined}
                tabIndex={selected ? 0 : -1}
                className={`${styles.tab} ${selected ? styles.tabActive : ''}`}
                onClick={() => setTab(item.key)}
                onKeyDown={(event) => handleTabKeyDown(event, index)}
              >
                {item.key === 'suggestions' && <Sparkles size={15} aria-hidden />}
                {item.key === 'history' && <History size={15} aria-hidden />}
                {item.label}
                <span className={styles.tabCount}>{count}</span>
              </button>
            );
          })}
        </div>
      )}

      {loading && !loaded && !data.demo && <p className={styles.loading}>Loading follow-ups…</p>}

      {(!loading || !!loaded || data.demo) && !clients.length && !loadError && (
        <EmptyState
          title="No assigned trainees yet"
          text="Follow-up tasks and suggestions appear only for active trainees currently assigned to you as their primary coach."
        />
      )}

      {clients.length > 0 && tab === 'open' && (
        <div id={`${idPrefix}-panel-open`} role="tabpanel" aria-labelledby={`${idPrefix}-tab-open`}>
          {openTasks.length ? (
            <ul className={styles.list}>
              {openTasks.map((task) => {
                const overdue = task.dueOn < today;
                const due = dueBadge(task.dueOn);
                const editing = editingId === task.id;
                const client = clientsById.get(task.userId);
                const isBusy = busyKey === `complete:${task.id}` || busyKey === `edit:${task.id}`;
                return (
                  <li
                    key={task.id}
                    className={`${styles.taskCard} ${overdue ? styles.taskCardOverdue : ''}`}
                  >
                    <div className={styles.taskRow}>
                      <button
                        type="button"
                        className={styles.checkButton}
                        aria-label={`Mark "${task.title}" complete`}
                        onClick={() => handleComplete(task)}
                        disabled={isBusy}
                      >
                        <span className={styles.checkCircle} aria-hidden />
                      </button>
                      <div className={styles.taskBody}>
                        <p className={styles.taskTitle}>{task.title}</p>
                        <div className={styles.taskMeta}>
                          <span className={styles.person}>
                            <Avatar name={task.userName} small />
                            {task.userName}
                          </span>
                          <span className={`${styles.badge} ${priorityClass(task.priority)}`}>
                            {TASK_PRIORITY_LABELS[task.priority]} priority
                          </span>
                          <span className={`${styles.badge} ${due.className}`}>{due.label}</span>
                        </div>
                      </div>
                      <div className={styles.taskActions}>
                        <button
                          type="button"
                          className={`button outline ${styles.actionBtn}`}
                          onClick={() => (editing ? setEditingId(null) : startEdit(task))}
                          disabled={isBusy}
                          aria-expanded={editing}
                        >
                          <Pencil size={14} aria-hidden />
                          {editing ? 'Close' : 'Edit'}
                        </button>
                      </div>
                    </div>

                    {editing && (
                      <form
                        className={styles.editBox}
                        onSubmit={(event) => handleSaveEdit(event, task)}
                        noValidate
                      >
                        <div className={styles.editGrid}>
                          <label
                            className={styles.field}
                            htmlFor={`${idPrefix}-edit-title-${task.id}`}
                          >
                            Title
                            <input
                              id={`${idPrefix}-edit-title-${task.id}`}
                              type="text"
                              maxLength={160}
                              value={editTitle}
                              onChange={(event) => setEditTitle(event.target.value)}
                              disabled={isBusy}
                            />
                          </label>
                          <label
                            className={styles.field}
                            htmlFor={`${idPrefix}-edit-due-${task.id}`}
                          >
                            Due date
                            <input
                              id={`${idPrefix}-edit-due-${task.id}`}
                              type="date"
                              min={client?.assignedOn ?? task.dueOn}
                              max={maxDue}
                              value={editDueOn}
                              onChange={(event) => setEditDueOn(event.target.value || editDueOn)}
                              disabled={isBusy}
                            />
                          </label>
                          <label
                            className={styles.field}
                            htmlFor={`${idPrefix}-edit-priority-${task.id}`}
                          >
                            Priority
                            <select
                              id={`${idPrefix}-edit-priority-${task.id}`}
                              value={editPriority}
                              onChange={(event) =>
                                setEditPriority(event.target.value as TaskPriority)
                              }
                              disabled={isBusy}
                            >
                              {TASK_PRIORITIES.map((priority) => (
                                <option key={priority} value={priority}>
                                  {TASK_PRIORITY_LABELS[priority]}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>
                        <div className={styles.editActions}>
                          <button
                            type="button"
                            className={`button outline ${styles.actionBtn}`}
                            onClick={() => setEditingId(null)}
                            disabled={isBusy}
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            className={`button dark ${styles.actionBtn}`}
                            disabled={isBusy}
                          >
                            {busyKey === `edit:${task.id}` ? 'Saving…' : 'Save changes'}
                          </button>
                        </div>
                      </form>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState
              title="No open follow-ups"
              text="Add a task above or review Suggestions built from your trainees' records since assignment."
            />
          )}
        </div>
      )}

      {clients.length > 0 && tab === 'suggestions' && (
        <div
          id={`${idPrefix}-panel-suggestions`}
          role="tabpanel"
          aria-labelledby={`${idPrefix}-tab-suggestions`}
        >
          {suggestions.length ? (
            <ul className={styles.list}>
              {suggestions.map((suggestion) => {
                const isBusy = busyKey === `suggest:${suggestion.key}`;
                return (
                  <li key={suggestion.key} className={styles.suggestionCard}>
                    <div className={styles.suggestionBody}>
                      <p className={styles.taskTitle}>{suggestion.title}</p>
                      <div className={styles.taskMeta}>
                        <span className={styles.person}>
                          <Avatar name={suggestion.userName} small />
                          {suggestion.userName}
                        </span>
                        <span className={`${styles.badge} ${priorityClass(suggestion.priority)}`}>
                          {TASK_PRIORITY_LABELS[suggestion.priority]} priority
                        </span>
                        <span className={`${styles.badge} ${styles.dueUpcoming}`}>
                          {SOURCE_LABELS[suggestion.source]}
                        </span>
                        <span className={`${styles.badge} ${dueBadge(suggestion.dueOn).className}`}>
                          {dueBadge(suggestion.dueOn).label}
                        </span>
                      </div>
                      <p className={styles.suggestionEvidence}>{suggestion.evidence}</p>
                    </div>
                    {suggestion.alreadyAdded ? (
                      <span className={styles.addedPill}>
                        <Check size={15} aria-hidden />
                        Added
                      </span>
                    ) : (
                      <button
                        type="button"
                        className={`button lime ${styles.actionBtn}`}
                        onClick={() => handleAddSuggestion(suggestion)}
                        disabled={isBusy}
                      >
                        <Plus size={15} aria-hidden />
                        {isBusy ? 'Adding…' : 'Add task'}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState
              title="No automatic suggestions right now"
              text="Suggestions appear when records dated since assignment show recovery flags, mobility pain, a missing plan or a quiet week."
            />
          )}
          <p className="microcopy">
            Suggestions summarize recorded data only; they are not clinical advice. Missing logs
            never mean missed sessions.
          </p>
        </div>
      )}

      {clients.length > 0 && tab === 'history' && (
        <div
          id={`${idPrefix}-panel-history`}
          role="tabpanel"
          aria-labelledby={`${idPrefix}-tab-history`}
          className={styles.historyDays}
        >
          <div className={styles.historyBar}>
            <label className={styles.historyDateField} htmlFor={`${idPrefix}-history-date`}>
              History through date
              <input
                id={`${idPrefix}-history-date`}
                type="date"
                min={earliestHistoryDate}
                max={today}
                value={historyDate}
                onChange={(event) => setHistoryDate(event.target.value || today)}
              />
            </label>
            <p className={styles.helperText}>
              Showing the {TASK_HISTORY_WINDOW}-day window ending {formatDay(historyDate)}.
            </p>
          </div>

          {history.map((bucket) => (
            <div key={bucket.date} className={styles.dayGroup}>
              <div className={styles.dayHeading}>
                <h3>{formatDay(bucket.date)}</h3>
                <span>
                  {bucket.completed.length} completed · {bucket.dueOpen.length} still open
                </span>
              </div>
              {!bucket.completed.length && !bucket.dueOpen.length && (
                <p className={styles.emptyInline}>No follow-ups completed or due on this day.</p>
              )}
              {bucket.completed.length > 0 && (
                <>
                  <p className={styles.daySubheading}>Completed</p>
                  <ul className={styles.list}>
                    {bucket.completed.map((task) => {
                      const isBusy = busyKey === `reopen:${task.id}`;
                      return (
                        <li
                          key={task.id}
                          className={`${styles.taskCard} ${styles.taskCardCompleted}`}
                        >
                          <div className={styles.taskRow}>
                            <span className={styles.checkButton} aria-hidden>
                              <span className={`${styles.checkCircle} ${styles.checkCircleDone}`}>
                                <Check size={14} />
                              </span>
                            </span>
                            <div className={styles.taskBody}>
                              <p className={`${styles.taskTitle} ${styles.taskTitleDone}`}>
                                {task.title}
                              </p>
                              <div className={styles.taskMeta}>
                                <span className={styles.person}>
                                  <Avatar name={task.userName} small />
                                  {task.userName}
                                </span>
                                <span className={`${styles.badge} ${priorityClass(task.priority)}`}>
                                  {TASK_PRIORITY_LABELS[task.priority]}
                                </span>
                                <span>
                                  Due {formatDay(task.dueOn)}
                                  {task.completedAt ? ` · Done ${timeLabel(task.completedAt)}` : ''}
                                </span>
                              </div>
                            </div>
                            <div className={styles.taskActions}>
                              <button
                                type="button"
                                className={`button outline ${styles.actionBtn}`}
                                onClick={() => handleReopen(task)}
                                disabled={isBusy}
                              >
                                <RotateCcw size={14} aria-hidden />
                                {isBusy ? 'Reopening…' : 'Reopen'}
                              </button>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
              {bucket.dueOpen.length > 0 && (
                <>
                  <p className={styles.daySubheading}>Still open (due this day)</p>
                  <ul className={styles.list}>
                    {bucket.dueOpen.map((task) => (
                      <li
                        key={task.id}
                        className={`${styles.taskCard} ${task.dueOn < today ? styles.taskCardOverdue : ''}`}
                      >
                        <div className={styles.taskRow}>
                          <button
                            type="button"
                            className={styles.checkButton}
                            aria-label={`Mark "${task.title}" complete`}
                            onClick={() => handleComplete(task)}
                            disabled={busyKey === `complete:${task.id}`}
                          >
                            <span className={styles.checkCircle} aria-hidden />
                          </button>
                          <div className={styles.taskBody}>
                            <p className={styles.taskTitle}>{task.title}</p>
                            <div className={styles.taskMeta}>
                              <span className={styles.person}>
                                <Avatar name={task.userName} small />
                                {task.userName}
                              </span>
                              <span className={`${styles.badge} ${priorityClass(task.priority)}`}>
                                {TASK_PRIORITY_LABELS[task.priority]} priority
                              </span>
                              <span className={`${styles.badge} ${dueBadge(task.dueOn).className}`}>
                                {dueBadge(task.dueOn).label}
                              </span>
                            </div>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
