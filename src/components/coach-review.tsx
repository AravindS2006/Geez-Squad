'use client';

import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Eye,
  EyeOff,
  FileText,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { fetchJson } from '@/lib/client';
import {
  REVIEW_DRAFT_CONSENT_VERSION,
  REVIEW_FOCUS_OPTIONS,
  REVIEW_WINDOWS,
  buildDeidentifiedDraftPayload,
  buildDeterministicDraft,
  buildWorkspaceReview,
  type ClientReview,
  type CoachAiStatus,
  type CoachReviewApiResponse,
  type CoachReviewDraft,
  type CoachReviewSummary,
  type DeidentifiedReviewPayload,
  type ProgressionTrend,
  type ReviewFocus,
  type ReviewPriority,
  type ReviewWindowDays,
} from '@/lib/coach-review';
import type { WorkspaceData } from '@/lib/types';
import { BarChart, type BarDatum } from './primitives/bar-chart';
import { useToast } from './primitives/toast';
import { Avatar, EmptyState, PageHeading, SectionTitle } from './ui';
import styles from './coach-review.module.css';

type TabKey = 'overview' | 'trainee' | 'assistant';
type PriorityFilter = 'all' | ReviewPriority;

const TABS: { key: TabKey; label: string }[] = [
  { key: 'overview', label: 'Weekly review' },
  { key: 'trainee', label: 'Trainee insights' },
  { key: 'assistant', label: 'Assistant draft' },
];

const PRIORITY_LABELS: Record<ReviewPriority, string> = {
  'needs-attention': 'Needs attention',
  watch: 'Watch',
  steady: 'Steady',
  new: 'New',
};

const FOCUS_LABELS: Record<ReviewFocus, string> = {
  weekly: 'Weekly check-in',
  retention: 'Retention & schedule',
  progression: 'Exercise progression',
  recovery: 'Recovery readiness',
};

const TREND_LABELS: Record<ProgressionTrend, string> = {
  'volume-up': 'Volume up',
  'load-up': 'Load up',
  steady: 'Steady',
  'volume-down': 'Volume down',
  'insufficient-data': 'Insufficient data',
};

function priorityBadgeClass(priority: ReviewPriority): string {
  if (priority === 'needs-attention') return `${styles.badge} ${styles.badgeHigh}`;
  if (priority === 'watch') return `${styles.badge} ${styles.badgeMedium}`;
  if (priority === 'steady') return `${styles.badge} ${styles.badgePositive}`;
  return `${styles.badge} ${styles.badgeInfo}`;
}

function trendBadgeClass(trend: ProgressionTrend): string {
  if (trend === 'volume-down') return `${styles.badge} ${styles.badgeMedium}`;
  if (trend === 'load-up' || trend === 'volume-up')
    return `${styles.badge} ${styles.badgePositive}`;
  return styles.badge;
}

function shortDay(isoDay: string): string {
  const parts = isoDay.split('-');
  return parts.length === 3 ? `${parts[1]}/${parts[2]}` : isoDay;
}

function formatDraftText(draft: CoachReviewDraft): string {
  return [
    draft.summary,
    '',
    'Key observations:',
    ...draft.observations.map((line) => `- ${line}`),
    '',
    'Suggested reply:',
    draft.suggestedReply,
    '',
    'Suggested next steps (manual review required):',
    ...draft.nextSteps.map((step) => `- ${step}`),
  ].join('\n');
}

/**
 * Coaching assistant, weekly review, evidence-based retention/progression insights,
 * and optional configured Gen AI deidentified draft flow with explicit consent.
 * Never assigns plans or sends messages automatically.
 */
export function CoachReview({ data }: { data: WorkspaceData }) {
  const { show } = useToast();
  const isCoachView = Boolean(data.permissions?.coach || data.user.role === 'coach' || data.demo);
  const traineeSelectId = useId();
  const focusSelectId = useId();
  const consentId = useId();

  const [windowDays, setWindowDays] = useState<ReviewWindowDays>(7);
  const [tab, setTab] = useState<TabKey>('overview');
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>('all');
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [focus, setFocus] = useState<ReviewFocus>('weekly');
  const [showPayloadPreview, setShowPayloadPreview] = useState(true);
  const [consentKey, setConsentKey] = useState<string>('');

  const [fetched, setFetched] = useState<{
    key: string;
    review?: CoachReviewSummary;
    ai?: CoachAiStatus;
    error?: string;
  } | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const [draft, setDraft] = useState<CoachReviewDraft | null>(null);
  const [draftKey, setDraftKey] = useState('');
  const [draftErrorState, setDraftErrorState] = useState<{ key: string; message: string } | null>(
    null,
  );
  const [draftBusy, setDraftBusy] = useState(false);
  const [copiedKey, setCopiedKey] = useState('');

  const studioId = data.studio?.id;
  const demo = data.demo;

  const demoReview = useMemo(
    () => (demo ? buildWorkspaceReview(data, { windowDays }) : null),
    [data, demo, windowDays],
  );

  const requestKey = `${studioId ?? 'none'}:${windowDays}:${refreshTick}`;

  useEffect(() => {
    if (demo || !isCoachView) return;
    const controller = new AbortController();
    fetchJson<CoachReviewApiResponse>(`/api/coach-review?days=${windowDays}`, {
      signal: controller.signal,
    })
      .then((response) => {
        if (controller.signal.aborted) return;
        setFetched({ key: requestKey, review: response.review, ai: response.ai });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        setFetched({
          key: requestKey,
          error:
            error instanceof Error ? error.message : 'Could not load the weekly coaching review.',
        });
      });
    return () => controller.abort();
  }, [demo, isCoachView, windowDays, requestKey]);

  const currentRemote = fetched?.key === requestKey ? fetched : null;
  const loading = !demo && isCoachView && !currentRemote;
  const loadError = !demo ? (currentRemote?.error ?? '') : '';

  const fallbackReview = useMemo(
    () => buildWorkspaceReview(data, { windowDays }),
    [data, windowDays],
  );

  const review = demo ? demoReview! : (currentRemote?.review ?? fallbackReview);

  const aiStatus: CoachAiStatus = demo
    ? { configured: false, consentVersion: REVIEW_DRAFT_CONSENT_VERSION }
    : (currentRemote?.ai ?? {
        configured: false,
        consentVersion: REVIEW_DRAFT_CONSENT_VERSION,
      });

  const activeTrainee: ClientReview | null = useMemo(() => {
    if (!review.trainees.length) return null;
    return review.trainees.find((item) => item.userId === selectedUserId) ?? review.trainees[0];
  }, [review.trainees, selectedUserId]);

  const filteredTrainees = useMemo(() => {
    if (priorityFilter === 'all') return review.trainees;
    return review.trainees.filter((item) => item.priority === priorityFilter);
  }, [review.trainees, priorityFilter]);

  const dailyChartData: BarDatum[] = useMemo(
    () =>
      review.cohort.daily.map((point) => ({
        key: point.date,
        label: shortDay(point.date),
        value: point.sets,
        detail: `${point.date}: ${point.sets} sets, ${point.activeTrainees} active trainees, ${point.checkIns} check-ins`,
      })),
    [review.cohort.daily],
  );

  const deidentifiedPayload: DeidentifiedReviewPayload | null = useMemo(() => {
    if (!activeTrainee) return null;
    return buildDeidentifiedDraftPayload(activeTrainee, { windowDays, focus });
  }, [activeTrainee, windowDays, focus]);

  const currentDraftKey = `${activeTrainee?.userId ?? ''}:${windowDays}:${focus}`;
  const aiConsent = consentKey === currentDraftKey;
  const visibleDraft = draftKey === currentDraftKey ? draft : null;
  const draftError = draftErrorState?.key === currentDraftKey ? draftErrorState.message : '';
  const copied = copiedKey === currentDraftKey;

  const handleSelectTrainee = useCallback((userId: string, nextTab: TabKey) => {
    setSelectedUserId(userId);
    setTab(nextTab);
  }, []);

  const handleGenerateLocalDraft = useCallback(async () => {
    if (!activeTrainee) return;
    setDraftBusy(true);
    setDraftErrorState(null);
    setCopiedKey('');
    try {
      if (demo) {
        setDraft(buildDeterministicDraft(activeTrainee, { windowDays, focus }));
        setDraftKey(currentDraftKey);
        return;
      }
      const response = await fetchJson<{
        draft: CoachReviewDraft;
        deidentifiedPreview: DeidentifiedReviewPayload;
        ai: CoachAiStatus;
      }>('/api/coach-review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'deterministic',
          studioId,
          userId: activeTrainee.userId,
          windowDays,
          focus,
        }),
      });
      setDraft(response.draft);
      setDraftKey(currentDraftKey);
      show('Local evidence draft ready for review.', 'success');
    } catch (error) {
      setDraftErrorState({
        key: currentDraftKey,
        message:
          error instanceof Error ? error.message : 'Could not build the local evidence draft.',
      });
    } finally {
      setDraftBusy(false);
    }
  }, [activeTrainee, currentDraftKey, demo, focus, show, studioId, windowDays]);

  const handleGenerateAiDraft = useCallback(async () => {
    if (!activeTrainee || !aiStatus.configured || !aiConsent) return;
    setDraftBusy(true);
    setDraftErrorState(null);
    setCopiedKey('');
    try {
      const response = await fetchJson<{
        draft: CoachReviewDraft;
        deidentifiedPreview: DeidentifiedReviewPayload;
        ai: CoachAiStatus;
      }>('/api/coach-review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'ai',
          studioId,
          userId: activeTrainee.userId,
          windowDays,
          focus,
          consent: {
            accepted: true,
            acknowledgedDeidentified: true,
            version: REVIEW_DRAFT_CONSENT_VERSION,
          },
        }),
      });
      setDraft(response.draft);
      setDraftKey(currentDraftKey);
      show('AI draft generated from deidentified metrics. Review before use.', 'success');
    } catch (error) {
      setDraftErrorState({
        key: currentDraftKey,
        message:
          error instanceof Error
            ? error.message
            : 'Could not generate AI draft. Try the local evidence draft instead.',
      });
    } finally {
      setDraftBusy(false);
    }
  }, [
    activeTrainee,
    aiConsent,
    aiStatus.configured,
    currentDraftKey,
    focus,
    show,
    studioId,
    windowDays,
  ]);

  const handleCopyDraft = useCallback(async () => {
    if (!visibleDraft) return;
    try {
      await navigator.clipboard.writeText(formatDraftText(visibleDraft));
      setCopiedKey(currentDraftKey);
      show('Draft copied to clipboard.', 'success');
    } catch {
      show('Copy failed. Select and copy the draft text manually.', 'warning');
    }
  }, [currentDraftKey, show, visibleDraft]);

  if (!isCoachView) {
    return (
      <section className={styles.root} aria-label="Coaching review">
        <EmptyState
          title="Coach access required"
          text="Weekly coaching reviews, retention signals, and assistant drafts are available only to active coaches and studio admins."
        />
      </section>
    );
  }

  return (
    <section className={styles.root} aria-label="Coaching review and assistant">
      <div className={styles.header}>
        <PageHeading
          eyebrow="COACHING ASSISTANT"
          title="Weekly review & insights"
          text={`Evidence-based retention and progression signals for ${review.studioWide ? 'your studio' : 'your assigned trainees'} (${review.windowStart} to ${review.windowEnd}).`}
        />
        <div className={styles.controls}>
          <div className={styles.windowGroup} role="group" aria-label="Review window">
            {REVIEW_WINDOWS.map((days) => (
              <button
                key={days}
                type="button"
                className={`${styles.windowButton} ${windowDays === days ? styles.windowButtonActive : ''}`}
                aria-pressed={windowDays === days}
                onClick={() => setWindowDays(days)}
              >
                {days}d
              </button>
            ))}
          </div>
          {!data.demo && (
            <button
              type="button"
              className={`button ghost ${styles.iconControl}`}
              onClick={() => setRefreshTick((value) => value + 1)}
              disabled={loading}
              aria-label="Refresh weekly review"
            >
              <RefreshCw size={16} aria-hidden="true" />
              <span>{loading ? 'Refreshing…' : 'Refresh'}</span>
            </button>
          )}
        </div>
      </div>

      {data.demo && (
        <p className={`${styles.banner} ${styles.bannerWarm}`} role="status">
          <Sparkles size={15} aria-hidden="true" />
          Demo preview — built locally from sample records. External AI drafting is disabled in demo
          mode.
        </p>
      )}

      <p className={styles.banner}>
        <Lock size={15} aria-hidden="true" />
        <span>
          Privacy & control: nutrition journals stay private and excluded. Nothing is sent to a
          trainee or assigned automatically — every suggestion requires manual coach review.
        </span>
      </p>

      {loadError && (
        <div className={styles.errorBox} role="alert">
          <span>{loadError}</span>
          <button
            type="button"
            className="button ghost"
            onClick={() => setRefreshTick((value) => value + 1)}
          >
            Retry
          </button>
        </div>
      )}

      <div className={styles.kpis} aria-label="Weekly review summary metrics">
        <div className={styles.kpi}>
          <span className={styles.kpiLabel}>
            {review.studioWide ? 'Studio trainees' : 'Assigned trainees'}
          </span>
          <strong className={styles.kpiValue}>{review.cohort.totalTrainees}</strong>
          <span className={styles.kpiDetail}>{review.cohort.activeTrainees} active in window</span>
        </div>
        <div className={styles.kpi}>
          <span className={styles.kpiLabel}>Needs attention</span>
          <strong className={styles.kpiValue}>{review.cohort.needsAttention}</strong>
          <span className={styles.kpiDetail}>{review.cohort.watch} on watch</span>
        </div>
        <div className={styles.kpi}>
          <span className={styles.kpiLabel}>Logged sets ({windowDays}d)</span>
          <strong className={styles.kpiValue}>{review.cohort.totalSets}</strong>
          <span className={styles.kpiDetail}>
            {review.cohort.priorTotalSets} in prior {windowDays}d
          </span>
        </div>
        <div className={styles.kpi}>
          <span className={styles.kpiLabel}>Check-ins ({windowDays}d)</span>
          <strong className={styles.kpiValue}>{review.cohort.totalCheckIns}</strong>
          <span className={styles.kpiDetail}>{review.cohort.flaggedTrainees} trainees flagged</span>
        </div>
        <div className={styles.kpi}>
          <span className={styles.kpiLabel}>Without plan</span>
          <strong className={styles.kpiValue}>{review.cohort.withoutPlan}</strong>
          <span className={styles.kpiDetail}>Manual assignment only</span>
        </div>
        <div className={styles.kpi}>
          <span className={styles.kpiLabel}>AI draft option</span>
          <strong className={styles.kpiValue}>{aiStatus.configured ? 'Ready' : 'Local'}</strong>
          <span className={styles.kpiDetail}>
            {aiStatus.configured ? 'Consent required per draft' : 'Deidentified AI not configured'}
          </span>
        </div>
      </div>

      <div className={styles.tabs} role="tablist" aria-label="Coach review sections">
        {TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={tab === item.key}
            className={`${styles.tab} ${tab === item.key ? styles.tabActive : ''}`}
            onClick={() => setTab(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {!review.trainees.length ? (
        <EmptyState
          title="No trainees in this review scope"
          text={
            review.studioWide
              ? 'Add or link studio members to see weekly retention and progression insights.'
              : 'No trainees are currently assigned to you. Assignment scope controls which reviews appear here.'
          }
        />
      ) : (
        <>
          {tab === 'overview' && (
            <div className={styles.grid}>
              <div className={styles.card}>
                <SectionTitle
                  title={`Daily logged sets (${windowDays} days)`}
                  detail="Activity counts are observed workout sets only. Absence of a log does not imply a missed session."
                />
                <BarChart
                  data={dailyChartData}
                  caption={`Daily logged sets across ${review.studioWide ? 'studio' : 'assigned'} trainees from ${review.windowStart} to ${review.windowEnd}.`}
                  height={160}
                />
              </div>

              <div className={styles.card}>
                <div className={styles.cardHeader}>
                  <div>
                    <h2 className={styles.cardTitle}>Retention & review queue</h2>
                    <p className={styles.cardSub}>
                      Sorted by evidence-backed priority. Select a trainee to inspect signals or
                      draft a reply.
                    </p>
                  </div>
                  <div className={styles.filters} role="group" aria-label="Filter by priority">
                    {(['all', 'needs-attention', 'watch', 'steady', 'new'] as PriorityFilter[]).map(
                      (key) => (
                        <button
                          key={key}
                          type="button"
                          className={`${styles.filterChip} ${priorityFilter === key ? styles.filterChipActive : ''}`}
                          aria-pressed={priorityFilter === key}
                          onClick={() => setPriorityFilter(key)}
                        >
                          {key === 'all' ? 'All' : PRIORITY_LABELS[key]}
                        </button>
                      ),
                    )}
                  </div>
                </div>

                {!filteredTrainees.length ? (
                  <p className={styles.cardSub}>No trainees match this filter right now.</p>
                ) : (
                  <div className={styles.roster}>
                    {filteredTrainees.map((trainee, index) => (
                      <div key={trainee.userId} className={styles.rosterRow}>
                        <div className={styles.rosterIdentity}>
                          <Avatar name={trainee.name} index={index} />
                          <div className={styles.rosterText}>
                            <span className={styles.rosterName}>{trainee.name}</span>
                            <span className={styles.rosterMeta}>
                              {trainee.activity.currentActiveDays} active days ·{' '}
                              {trainee.activity.currentSets} sets ({trainee.activity.priorSets}{' '}
                              prior) ·{' '}
                              {trainee.hasAssignedPlan
                                ? trainee.assignedPlanName || 'Plan assigned'
                                : 'No plan'}
                            </span>
                            <div className={styles.badgeRow}>
                              <span className={priorityBadgeClass(trainee.priority)}>
                                {PRIORITY_LABELS[trainee.priority]}
                              </span>
                              {trainee.retentionSignals.slice(0, 2).map((signal) => (
                                <span
                                  key={signal.code}
                                  className={`${styles.badge} ${
                                    signal.severity === 'high'
                                      ? styles.badgeHigh
                                      : signal.severity === 'medium'
                                        ? styles.badgeMedium
                                        : styles.badgePositive
                                  }`}
                                >
                                  {signal.title}
                                </span>
                              ))}
                            </div>
                          </div>
                        </div>
                        <div className={styles.buttonRow}>
                          <button
                            type="button"
                            className={`button ghost ${styles.actionButton}`}
                            onClick={() => handleSelectTrainee(trainee.userId, 'trainee')}
                          >
                            <TrendingUp size={15} aria-hidden="true" /> Insights
                          </button>
                          <button
                            type="button"
                            className={`button lime ${styles.actionButton}`}
                            onClick={() => handleSelectTrainee(trainee.userId, 'assistant')}
                          >
                            <FileText size={15} aria-hidden="true" /> Draft review
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'trainee' && activeTrainee && (
            <div className={styles.grid}>
              <div className={styles.card}>
                <div className={styles.traineeSelectRow}>
                  <div className={styles.field}>
                    <label htmlFor={traineeSelectId} className={styles.fieldLabel}>
                      Trainee
                    </label>
                    <select
                      id={traineeSelectId}
                      className={styles.select}
                      value={activeTrainee.userId}
                      onChange={(event) => setSelectedUserId(event.target.value)}
                    >
                      {review.trainees.map((item) => (
                        <option key={item.userId} value={item.userId}>
                          {item.name} — {PRIORITY_LABELS[item.priority]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    className={`button lime ${styles.actionButton}`}
                    onClick={() => setTab('assistant')}
                  >
                    <Sparkles size={15} aria-hidden="true" /> Open assistant draft
                  </button>
                </div>

                <div className={styles.badgeRow}>
                  <span className={priorityBadgeClass(activeTrainee.priority)}>
                    {PRIORITY_LABELS[activeTrainee.priority]}
                  </span>
                  <span className={`${styles.badge} ${styles.badgeInfo}`}>
                    Visible since {activeTrainee.visibleSinceOn} ({activeTrainee.daysVisible}d)
                  </span>
                  <span className={styles.badge}>
                    {activeTrainee.activity.currentActiveDays} active days ·{' '}
                    {activeTrainee.activity.currentCompletedSets}/
                    {activeTrainee.activity.currentSets} sets completed
                  </span>
                  {activeTrainee.recovery.avgEnergy !== null && (
                    <span className={styles.badge}>
                      Avg energy {activeTrainee.recovery.avgEnergy}/5
                    </span>
                  )}
                  {activeTrainee.recovery.avgSoreness !== null && (
                    <span className={styles.badge}>
                      Avg soreness {activeTrainee.recovery.avgSoreness}/5
                    </span>
                  )}
                </div>
              </div>

              <div className={styles.split}>
                <div className={styles.card}>
                  <h2 className={styles.cardTitle}>Evidence-based retention signals</h2>
                  {!activeTrainee.retentionSignals.length ? (
                    <p className={styles.cardSub}>
                      No risk signals flagged for the last {windowDays} days.
                    </p>
                  ) : (
                    <ul className={styles.signalList}>
                      {activeTrainee.retentionSignals.map((signal) => (
                        <li
                          key={signal.code}
                          className={`${styles.signalItem} ${
                            signal.severity === 'high'
                              ? styles.signalItemHigh
                              : signal.severity === 'medium'
                                ? styles.signalItemMedium
                                : styles.signalItemPositive
                          }`}
                        >
                          <span className={styles.signalTitle}>{signal.title}</span>
                          <span className={styles.signalEvidence}>{signal.evidence}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className={styles.card}>
                  <h2 className={styles.cardTitle}>Suggested next actions</h2>
                  <p className={styles.cardSub}>
                    Suggestions only — no plans or tasks are assigned automatically.
                  </p>
                  {!activeTrainee.suggestedActions.length ? (
                    <p className={styles.cardSub}>
                      Keep the current rhythm steady and check in at your next session.
                    </p>
                  ) : (
                    <ul className={styles.signalList}>
                      {activeTrainee.suggestedActions.map((action) => (
                        <li key={action.id} className={styles.signalItem}>
                          <span className={styles.signalTitle}>{action.title}</span>
                          <span className={styles.signalEvidence}>{action.rationale}</span>
                          <span className={styles.kpiDetail}>{action.evidence}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              <div className={styles.card}>
                <SectionTitle
                  title="Exercise progression"
                  detail="Separated by exercise, target unit, rule version, and measurement source so counts are never blended across incompatible rules."
                />
                {!activeTrainee.progression.length ? (
                  <p className={styles.cardSub}>
                    No logged workout sets in the current or prior {windowDays}-day window.
                  </p>
                ) : (
                  <div className={styles.tableWrap}>
                    <table className={styles.table}>
                      <thead>
                        <tr>
                          <th>Exercise</th>
                          <th>Source / rules</th>
                          <th>Sets (now / prior)</th>
                          <th>Trend</th>
                          <th>Evidence</th>
                        </tr>
                      </thead>
                      <tbody>
                        {activeTrainee.progression.map((item) => (
                          <tr key={item.key}>
                            <td>
                              <strong>{item.exerciseName}</strong>
                            </td>
                            <td>
                              {item.measurementSource} · {item.ruleVersion} · {item.targetUnit}
                            </td>
                            <td className={styles.mono}>
                              {item.currentSets} / {item.priorSets}
                            </td>
                            <td>
                              <span className={trendBadgeClass(item.trend)}>
                                {TREND_LABELS[item.trend]}
                              </span>
                            </td>
                            <td>{item.evidence}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'assistant' && activeTrainee && deidentifiedPayload && (
            <div className={styles.grid}>
              <div className={styles.card}>
                <div className={styles.traineeSelectRow}>
                  <div className={styles.field}>
                    <label htmlFor={`${traineeSelectId}-draft`} className={styles.fieldLabel}>
                      Trainee
                    </label>
                    <select
                      id={`${traineeSelectId}-draft`}
                      className={styles.select}
                      value={activeTrainee.userId}
                      onChange={(event) => setSelectedUserId(event.target.value)}
                    >
                      {review.trainees.map((item) => (
                        <option key={item.userId} value={item.userId}>
                          {item.name} — {PRIORITY_LABELS[item.priority]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className={styles.field}>
                    <label htmlFor={focusSelectId} className={styles.fieldLabel}>
                      Draft focus
                    </label>
                    <select
                      id={focusSelectId}
                      className={styles.select}
                      value={focus}
                      onChange={(event) => setFocus(event.target.value as ReviewFocus)}
                    >
                      {REVIEW_FOCUS_OPTIONS.map((option) => (
                        <option key={option} value={option}>
                          {FOCUS_LABELS[option]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className={styles.cardHeader}>
                  <div>
                    <h2 className={styles.cardTitle}>Deidentified payload preview</h2>
                    <p className={styles.cardSub}>
                      No names, emails, phones, IDs, free-text notes, custom exercise names, exact
                      timestamps, or nutrition entries are included.
                    </p>
                  </div>
                  <button
                    type="button"
                    className={`button ghost ${styles.actionButton}`}
                    onClick={() => setShowPayloadPreview((prev) => !prev)}
                  >
                    {showPayloadPreview ? (
                      <>
                        <EyeOff size={15} aria-hidden="true" /> Hide preview
                      </>
                    ) : (
                      <>
                        <Eye size={15} aria-hidden="true" /> Show preview
                      </>
                    )}
                  </button>
                </div>

                {showPayloadPreview && (
                  <pre className={styles.previewBox} aria-label="Deidentified metrics JSON preview">
                    {JSON.stringify(deidentifiedPayload, null, 2)}
                  </pre>
                )}

                <div className={styles.consentBox}>
                  <div className={styles.badgeRow}>
                    <span
                      className={`${styles.badge} ${aiStatus.configured ? styles.badgePositive : styles.badgeInfo}`}
                    >
                      <ShieldCheck size={13} aria-hidden="true" />
                      {aiStatus.configured
                        ? 'Configured AI provider available (explicit consent required)'
                        : 'Optional AI provider not configured — local draft only'}
                    </span>
                  </div>

                  <label htmlFor={consentId} className={styles.consentLabel}>
                    <input
                      id={consentId}
                      type="checkbox"
                      checked={aiConsent}
                      disabled={!aiStatus.configured || draftBusy}
                      onChange={(event) =>
                        setConsentKey(event.target.checked ? currentDraftKey : '')
                      }
                    />
                    <span>
                      I consent to sending <strong>only the deidentified aggregate metrics</strong>{' '}
                      shown above (consent version {REVIEW_DRAFT_CONSENT_VERSION}) to the
                      studio&apos;s configured AI provider to generate a draft. Nothing will be sent
                      to the trainee or assigned automatically.
                    </span>
                  </label>

                  <div className={styles.buttonRow}>
                    <button
                      type="button"
                      className={`button ghost ${styles.actionButton}`}
                      disabled={draftBusy}
                      onClick={handleGenerateLocalDraft}
                    >
                      <FileText size={15} aria-hidden="true" />
                      {draftBusy ? 'Drafting…' : 'Build local evidence draft'}
                    </button>
                    <button
                      type="button"
                      className={`button lime ${styles.actionButton}`}
                      disabled={!aiStatus.configured || !aiConsent || draftBusy}
                      onClick={handleGenerateAiDraft}
                    >
                      <Sparkles size={15} aria-hidden="true" />
                      {draftBusy ? 'Generating…' : 'Draft with AI (deidentified)'}
                    </button>
                  </div>
                </div>

                {draftError && (
                  <div className={styles.errorBox} role="alert">
                    <span>
                      <AlertTriangle size={15} aria-hidden="true" /> {draftError}
                    </span>
                  </div>
                )}

                {visibleDraft && (
                  <article className={styles.draftOutput} aria-label="Generated coaching draft">
                    <div className={styles.cardHeader}>
                      <div className={styles.badgeRow}>
                        <span
                          className={`${styles.badge} ${
                            visibleDraft.source === 'ai-draft'
                              ? styles.badgeInfo
                              : styles.badgePositive
                          }`}
                        >
                          {visibleDraft.source === 'ai-draft'
                            ? 'AI-generated draft · Review required'
                            : 'Local evidence draft'}
                        </span>
                        <span className={styles.badge}>
                          {visibleDraft.deidentified ? 'Deidentified payload' : 'Local only'}
                        </span>
                        <span className={styles.badge}>No auto-assignment</span>
                      </div>
                      <button
                        type="button"
                        className={`button ghost ${styles.actionButton}`}
                        onClick={handleCopyDraft}
                      >
                        {copied ? (
                          <>
                            <Check size={15} aria-hidden="true" /> Copied
                          </>
                        ) : (
                          <>
                            <Copy size={15} aria-hidden="true" /> Copy draft
                          </>
                        )}
                      </button>
                    </div>

                    <p className={styles.cardTitle}>{visibleDraft.summary}</p>

                    <div>
                      <h3 className={styles.fieldLabel}>Evidence observations</h3>
                      <ul className={styles.list}>
                        {visibleDraft.observations.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>

                    <div>
                      <h3 className={styles.fieldLabel}>Suggested reply (copy & edit manually)</h3>
                      <p className={styles.replyBox}>{visibleDraft.suggestedReply}</p>
                    </div>

                    <div>
                      <h3 className={styles.fieldLabel}>Suggested next steps</h3>
                      <ul className={styles.list}>
                        {visibleDraft.nextSteps.map((step) => (
                          <li key={step}>{step}</li>
                        ))}
                      </ul>
                    </div>

                    <ul className={styles.caveatList}>
                      {visibleDraft.caveats.map((caveat) => (
                        <li key={caveat}>{caveat}</li>
                      ))}
                    </ul>
                  </article>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
