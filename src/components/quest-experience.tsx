'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  ArrowDown,
  ArrowUpRight,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  Cloud,
  CloudOff,
  Copy,
  Flame,
  MessageCircle,
  RefreshCw,
  RotateCcw,
  Share2,
  ShieldCheck,
  Target,
  Trophy,
} from 'lucide-react';
import { TrialButton } from '@/components/landing/trial';
import { useToast } from '@/components/primitives/toast';
import { ApiClientError, fetchJson } from '@/lib/client';
import { whatsappLink } from '@/lib/contact';
import type { MonthlyChallenge } from '@/lib/landing-content';
import {
  QUEST_DAILY_POINTS,
  QUEST_LEVELS,
  QUEST_REMINDER_SLOTS,
  QUEST_STREAK_BONUS,
  QUEST_STREAK_STEP,
  buildQuestReferralUrl,
  buildQuestReminderCalendar,
  buildQuestShareText,
  buildQuestWhatsAppShareUrl,
  computeQuestScore,
  emptyQuestProgress,
  formatQuestDay,
  hasQuestProgressActivity,
  parseQuestProgressRecord,
  parseStoredQuestState,
  questStorageKey,
  serializeQuestState,
  setQuestLevel,
  toggleQuestDay,
  toggleQuestDrill,
  type QuestProgress,
  type QuestReminderSlot,
  type QuestSource,
} from '@/lib/quest-participation';
import s from './quest-experience.module.css';

type QuestExperienceProps = {
  challenge: MonthlyChallenge;
  nextChallenge: MonthlyChallenge | null;
  month: string;
  monthLabel: string;
  today: string;
  daysInMonth: number;
  daysLeft: number;
  monthDays: string[];
  source: QuestSource;
  expired: boolean;
  preview: boolean;
  initialOrigin: string;
  signedIn?: boolean;
  initialAccountProgress?: QuestProgress | null;
  initialAccountUpdatedAt?: string | null;
  photo: string;
  photoAlt: string;
  photoFocus: string;
  photoUnoptimized: boolean;
};

type SyncResponse = {
  month: string;
  progress: QuestProgress | null;
  updatedAt: string | null;
  merged?: boolean;
};

type FailedSyncAction =
  { kind: 'write'; mode: 'replace' | 'merge'; progress: QuestProgress } | { kind: 'delete' };

const FOCUS_REFRESH_COOLDOWN_MS = 15_000;

const QUEST_STORE_EVENT = 'geez-quest-progress';
const NOOP_UNSUB = () => {};

function subscribeOrigin() {
  return NOOP_UNSUB;
}

function subscribeCanShare() {
  return NOOP_UNSUB;
}

function subscribeQuestStorage(onStoreChange: () => void) {
  const handle = () => onStoreChange();
  window.addEventListener('storage', handle);
  window.addEventListener(QUEST_STORE_EVENT, handle);
  return () => {
    window.removeEventListener('storage', handle);
    window.removeEventListener(QUEST_STORE_EVENT, handle);
  };
}

function readRawProgress(storageKey: string): string | null {
  try {
    return window.localStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

let writableCache: boolean | null = null;

function checkStorageWritable(storageKey: string): boolean {
  if (writableCache !== null) return writableCache;
  try {
    const probe = `${storageKey}:__probe`;
    window.localStorage.setItem(probe, '1');
    window.localStorage.removeItem(probe);
    writableCache = true;
  } catch {
    writableCache = false;
  }
  return writableCache;
}

function writeRawProgress(storageKey: string, value: string | null): boolean {
  try {
    if (value === null) window.localStorage.removeItem(storageKey);
    else window.localStorage.setItem(storageKey, value);
    writableCache = true;
    window.dispatchEvent(new Event(QUEST_STORE_EVENT));
    return true;
  } catch {
    writableCache = false;
    return false;
  }
}

export function QuestExperience({
  challenge,
  nextChallenge,
  month,
  monthLabel,
  today,
  daysInMonth,
  daysLeft,
  monthDays,
  source,
  expired,
  preview,
  initialOrigin,
  signedIn = false,
  initialAccountProgress = null,
  initialAccountUpdatedAt = null,
  photo,
  photoAlt,
  photoFocus,
  photoUnoptimized,
}: QuestExperienceProps) {
  const toast = useToast();
  const storageKey = useMemo(
    () => questStorageKey(month, challenge.id, challenge.title),
    [month, challenge.id, challenge.title],
  );
  const drills = challenge.drills;

  const rawStored = useSyncExternalStore(
    subscribeQuestStorage,
    () => readRawProgress(storageKey),
    () => null,
  );
  const storageWritable = useSyncExternalStore(
    subscribeOrigin,
    () => checkStorageWritable(storageKey),
    () => true,
  );
  const origin = useSyncExternalStore(
    subscribeOrigin,
    () => window.location.origin,
    () => initialOrigin,
  );
  const canNativeShare = useSyncExternalStore(
    subscribeCanShare,
    () => typeof navigator !== 'undefined' && typeof navigator.share === 'function',
    () => false,
  );

  const [accountActive, setAccountActive] = useState(signedIn);
  const [accountProgress, setAccountProgress] = useState<QuestProgress>(() =>
    initialAccountProgress
      ? parseQuestProgressRecord(initialAccountProgress, month, drills, today)
      : emptyQuestProgress(month),
  );
  const [accountUpdatedAt, setAccountUpdatedAt] = useState<string | null>(initialAccountUpdatedAt);
  const [syncState, setSyncState] = useState<'idle' | 'syncing' | 'synced' | 'error'>(
    signedIn && initialAccountUpdatedAt ? 'synced' : 'idle',
  );
  const [syncMessage, setSyncMessage] = useState('');
  const writeSeqRef = useRef(0);
  const inFlightRef = useRef(false);
  const lastRefreshRef = useRef(0);
  const migratedRef = useRef(false);
  const failedSyncRef = useRef<FailedSyncAction | null>(null);

  const localProgress: QuestProgress = useMemo(
    () => parseStoredQuestState(rawStored, month, drills, today),
    [rawStored, month, drills, today],
  );
  const progress: QuestProgress = accountActive ? accountProgress : localProgress;
  const summary = useMemo(
    () => computeQuestScore(progress, month, today, daysInMonth),
    [progress, month, today, daysInMonth],
  );
  const drillsDoneToday = useMemo(
    () => (progress.drillsDay === today ? progress.drillsDone : []),
    [progress.drillsDay, progress.drillsDone, today],
  );
  const levelInfo = QUEST_LEVELS.find((item) => item.id === progress.level) ?? QUEST_LEVELS[0];

  const [trackerStatus, setTrackerStatus] = useState('');
  const [shareStatus, setShareStatus] = useState('');
  const [reminderSlot, setReminderSlot] = useState<QuestReminderSlot>('morning');
  const [confirmReset, setConfirmReset] = useState(false);
  const shareInputRef = useRef<HTMLInputElement>(null);

  const shareUrl = useMemo(() => buildQuestReferralUrl(origin, month), [origin, month]);
  const shareText = useMemo(
    () =>
      buildQuestShareText({
        title: challenge.title,
        month,
        dailyTarget: challenge.dailyTarget,
        origin,
        referral: true,
      }),
    [challenge.title, month, challenge.dailyTarget, origin],
  );
  const whatsAppInviteUrl = useMemo(() => buildQuestWhatsAppShareUrl(shareText), [shareText]);

  const handleAuthLost = useCallback(
    (fallbackProgress?: QuestProgress) => {
      failedSyncRef.current = null;
      setAccountActive(false);
      setSyncState('idle');
      setSyncMessage('Session expired. Progress stays on this device until you sign in again.');
      if (fallbackProgress) {
        writeRawProgress(storageKey, serializeQuestState(fallbackProgress));
      }
      setTrackerStatus('Session expired — saved on this device. Sign in again to sync.');
      toast.show('Session expired. Progress saved locally on this device.', 'warning');
    },
    [storageKey, toast],
  );

  const syncWrite = useCallback(
    async (
      next: QuestProgress,
      mode: 'replace' | 'merge',
      successMessage: string,
      clearLocalOnSuccess = false,
    ) => {
      const seq = ++writeSeqRef.current;
      inFlightRef.current = true;
      setSyncState('syncing');
      setSyncMessage('');
      try {
        const res = await fetchJson<SyncResponse>('/api/quest-progress', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ month, mode, progress: next }),
        });
        if (seq !== writeSeqRef.current) return;
        const sanitized = res.progress
          ? parseQuestProgressRecord(res.progress, month, drills, today)
          : next;
        setAccountProgress(sanitized);
        setAccountUpdatedAt(res.updatedAt);
        setSyncState('synced');
        failedSyncRef.current = null;
        if (clearLocalOnSuccess) {
          writeRawProgress(storageKey, null);
        }
        setTrackerStatus(successMessage);
        setSyncMessage(
          mode === 'merge' ? 'Local progress merged and synced across your devices.' : '',
        );
      } catch (error) {
        if (seq !== writeSeqRef.current) return;
        if (error instanceof ApiClientError && error.status === 401) {
          handleAuthLost(mode === 'replace' ? next : undefined);
          return;
        }
        failedSyncRef.current = { kind: 'write', mode, progress: next };
        setSyncState('error');
        setSyncMessage('Could not sync to your account yet. Retry to save across devices.');
        setTrackerStatus('Updated here, waiting to sync to your account.');
      } finally {
        if (seq === writeSeqRef.current) inFlightRef.current = false;
      }
    },
    [drills, handleAuthLost, month, storageKey, today],
  );

  const refreshAccount = useCallback(
    async (manual = false) => {
      if (!accountActive || inFlightRef.current || expired) return;
      const nowMs = Date.now();
      if (!manual && nowMs - lastRefreshRef.current < FOCUS_REFRESH_COOLDOWN_MS) return;
      lastRefreshRef.current = nowMs;
      const seq = writeSeqRef.current;
      if (manual) setSyncState('syncing');
      try {
        const res = await fetchJson<SyncResponse>(
          `/api/quest-progress?month=${encodeURIComponent(month)}`,
        );
        if (seq !== writeSeqRef.current || inFlightRef.current) return;
        setAccountProgress(
          res.progress
            ? parseQuestProgressRecord(res.progress, month, drills, today)
            : emptyQuestProgress(month),
        );
        setAccountUpdatedAt(res.updatedAt);
        failedSyncRef.current = null;
        setSyncState(res.updatedAt ? 'synced' : 'idle');
        setSyncMessage(manual ? 'Synced with your latest account progress.' : '');
      } catch (error) {
        if (error instanceof ApiClientError && error.status === 401) {
          handleAuthLost();
          return;
        }
        if (manual) {
          setSyncState('error');
          setSyncMessage('Could not refresh from your account. Please retry.');
        }
      }
    },
    [accountActive, drills, expired, handleAuthLost, month, today],
  );

  // One-time migration when a visitor with local anonymous progress is now signed in.
  useEffect(() => {
    if (!accountActive || expired || migratedRef.current) return;
    const raw = readRawProgress(storageKey);
    if (!raw) {
      migratedRef.current = true;
      return;
    }
    const guestProgress = parseStoredQuestState(raw, month, drills, today);
    if (!hasQuestProgressActivity(guestProgress)) {
      migratedRef.current = true;
      return;
    }
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled || migratedRef.current) return;
      migratedRef.current = true;
      void syncWrite(
        guestProgress,
        'merge',
        'Your local progress has been synced to your account.',
        true,
      );
    });
    return () => {
      cancelled = true;
    };
  }, [accountActive, drills, expired, month, storageKey, syncWrite, today]);

  // Refresh cross-device state when the user returns to this tab.
  useEffect(() => {
    if (!accountActive || expired) return;
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void refreshAccount(false);
      }
    };
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('focus', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [accountActive, expired, refreshAccount]);

  const commit = useCallback(
    (next: QuestProgress, message: string) => {
      if (accountActive) {
        setAccountProgress(next);
        setTrackerStatus(message);
        void syncWrite(next, 'replace', message);
        return;
      }
      const ok = writeRawProgress(storageKey, serializeQuestState(next));
      setTrackerStatus(
        ok ? message : 'This browser blocked local saving. Check-ins cannot persist here.',
      );
      if (!ok) toast.show('Browser storage is unavailable on this device.', 'warning');
    },
    [accountActive, storageKey, syncWrite, toast],
  );

  function handleToggleToday() {
    const next = toggleQuestDay(progress, today, month, today);
    const nextSummary = computeQuestScore(next, month, today, daysInMonth);
    setConfirmReset(false);
    commit(
      next,
      nextSummary.loggedToday
        ? `Today logged. ${nextSummary.score} points · ${nextSummary.currentStreak}-day streak.`
        : `Today removed. ${nextSummary.score} points.`,
    );
  }

  function handleToggleDay(day: string) {
    const next = toggleQuestDay(progress, day, month, today);
    const nextSummary = computeQuestScore(next, month, today, daysInMonth);
    const added = next.checkedDays.includes(day);
    commit(
      next,
      `${formatQuestDay(day)} ${added ? 'logged' : 'removed'}. ${nextSummary.score} points · ${nextSummary.totalDays} days.`,
    );
  }

  function handleToggleDrill(drill: string) {
    const next = toggleQuestDrill(progress, drill, drills, today);
    const count = next.drillsDay === today ? next.drillsDone.length : 0;
    commit(next, `${count} of ${drills.length} drills ticked for today.`);
  }

  function handleLevel(level: QuestProgress['level']) {
    const next = setQuestLevel(progress, level);
    const picked = QUEST_LEVELS.find((item) => item.id === level);
    commit(next, picked ? `Pace set to ${picked.label}.` : 'Pace updated.');
  }

  async function handleResetAccount() {
    const seq = ++writeSeqRef.current;
    inFlightRef.current = true;
    setSyncState('syncing');
    setSyncMessage('');
    try {
      await fetchJson<{ ok: boolean; deleted: boolean; month: string }>(
        `/api/quest-progress?month=${encodeURIComponent(month)}`,
        { method: 'DELETE' },
      );
      if (seq !== writeSeqRef.current) return;
      writeRawProgress(storageKey, null);
      setAccountProgress(emptyQuestProgress(month));
      setAccountUpdatedAt(null);
      failedSyncRef.current = null;
      setSyncState('idle');
      setConfirmReset(false);
      setTrackerStatus('Quest progress cleared from your account.');
    } catch (error) {
      if (seq !== writeSeqRef.current) return;
      if (error instanceof ApiClientError && error.status === 401) {
        handleAuthLost();
        return;
      }
      failedSyncRef.current = { kind: 'delete' };
      setSyncState('error');
      setSyncMessage('Could not clear your account progress. Please retry.');
      setTrackerStatus('Could not clear quest progress from your account.');
    } finally {
      if (seq === writeSeqRef.current) inFlightRef.current = false;
    }
  }

  function handleReset() {
    if (accountActive) {
      void handleResetAccount();
      return;
    }
    const ok = writeRawProgress(storageKey, null);
    setConfirmReset(false);
    setTrackerStatus(
      ok ? 'Quest progress cleared on this device.' : 'Could not clear browser storage.',
    );
  }

  function handleRetrySync() {
    const failed = failedSyncRef.current;
    if (!failed) {
      void refreshAccount(true);
      return;
    }
    if (failed.kind === 'delete') {
      void handleResetAccount();
      return;
    }
    void syncWrite(
      failed.progress,
      failed.mode,
      failed.mode === 'merge'
        ? 'Your local progress has been synced to your account.'
        : 'Progress synced to your account.',
      failed.mode === 'merge',
    );
  }

  async function handleCopyInvite() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareStatus('Invite link copied. No personal details included.');
      toast.show('Public quest invite link copied.', 'success');
    } catch {
      shareInputRef.current?.focus();
      shareInputRef.current?.select();
      setShareStatus('Select and copy the public link above.');
    }
  }

  async function handleNativeShare() {
    try {
      await navigator.share({
        title: `${challenge.title} — Geez Squad free quest`,
        text: shareText,
        url: shareUrl,
      });
      setShareStatus('Shared without any personal details.');
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      await handleCopyInvite();
    }
  }

  function handleDownloadReminder() {
    const ics = buildQuestReminderCalendar({
      title: challenge.title,
      month,
      origin,
      slot: reminderSlot,
      now: new Date(),
    });
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `geez-quest-${month}-${reminderSlot}.ics`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setTrackerStatus('Calendar reminder downloaded. It is tentative and not a booked session.');
  }

  const questPayload = {
    month,
    title: challenge.title,
    id: challenge.id,
    source,
  };

  const monthComplete = summary.totalDays >= daysInMonth;
  const lastDay = today === monthDays.at(-1);
  const allDrillsTicked = drills.length > 0 && drillsDoneToday.length === drills.length;
  const earnedBonusToday =
    summary.loggedToday &&
    summary.currentStreak > 0 &&
    summary.currentStreak % QUEST_STREAK_STEP === 0;
  const nextActionText = monthComplete
    ? `Month complete — all ${daysInMonth} days logged.`
    : summary.loggedToday
      ? lastDay
        ? 'Today is complete. Review any missed check-ins before the month ends.'
        : earnedBonusToday
          ? `+${QUEST_STREAK_BONUS} bonus earned for your ${summary.currentStreak}-day run. Come back tomorrow.`
          : `Today is complete. ${summary.daysToNextBonus} more ${summary.daysToNextBonus === 1 ? 'day' : 'days'} for the next +${QUEST_STREAK_BONUS} bonus.`
      : allDrillsTicked
        ? `All ${drills.length} drills ticked — tap Log today’s check-in below.`
        : drillsDoneToday.length > 0
          ? `${drillsDoneToday.length} of ${drills.length} drills ticked — log today’s check-in when you finish.`
          : summary.currentStreak > 0 && summary.daysToNextBonus === 1
            ? `Log today to hit a ${summary.currentStreak + 1}-day run (+${QUEST_STREAK_BONUS} bonus).`
            : 'Finish today’s drills, then log your check-in.';
  const completionBadge = monthComplete
    ? 'Month complete'
    : summary.loggedToday
      ? 'Today done'
      : 'Pending today';

  return (
    <div className={s.page}>
      {preview && (
        <p className={s.banner} role="status">
          <strong>Preview mode.</strong> Links shared from this page always point to the public
          monthly quest.
        </p>
      )}

      <section className={s.hero} aria-labelledby="quest-title">
        <div className={s.copy}>
          <p className={s.kicker}>
            Free quest · {monthLabel}
            {!expired ? ` · ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left` : ''}
          </p>
          <h1 id="quest-title" className={s.title}>
            {challenge.title}
          </h1>
          {expired ? (
            <div className={s.expiredBox}>
              <p>
                That link is for a different month. The current quest is shown above so you can join
                this month’s rules instead.
              </p>
              <Link className={s.primaryBtn} href="/quests">
                See this month’s quest <ArrowUpRight size={19} aria-hidden="true" />
              </Link>
            </div>
          ) : (
            <>
              <p className={s.lead}>
                {challenge.tagline ? `${challenge.tagline} ` : ''}
                Try it on your own right here, or request a free coached intro in Chennai or live
                online. Start at your pace with no account needed.
              </p>
              <div className={s.actions}>
                <TrialButton className={s.primaryBtn} quest={questPayload}>
                  Join for free <ArrowUpRight size={20} aria-hidden="true" />
                </TrialButton>
                <a className={s.secondaryBtn} href="#participate">
                  {monthComplete
                    ? 'Month complete · review'
                    : summary.loggedToday
                      ? `Today complete · ${summary.totalDays}d`
                      : summary.totalDays > 0
                        ? `Continue today · ${summary.totalDays}d`
                        : 'Start today’s check-in'}
                  {summary.loggedToday ? (
                    <CheckCircle2 size={18} aria-hidden="true" />
                  ) : (
                    <ArrowDown size={18} aria-hidden="true" />
                  )}
                </a>
              </div>
              <p className={s.trustNote}>
                Request only — no account or payment. Sending a request asks the studio to call and
                confirm a time; it is not an instant appointment.
              </p>
            </>
          )}
        </div>

        <figure className={s.portrait}>
          <Image
            src={photo}
            unoptimized={photoUnoptimized}
            alt={photoAlt}
            fill
            preload
            sizes="(max-width: 740px) 94vw, 46vw"
            style={{ objectPosition: photoFocus }}
          />
          {!expired && (
            <figcaption className={s.portraitBadge}>
              <Trophy size={14} aria-hidden="true" />
              {daysLeft} {daysLeft === 1 ? 'day' : 'days'} left in {monthLabel.split(' ')[0]}
            </figcaption>
          )}
        </figure>
      </section>

      <section id="rules" className={s.section} aria-labelledby="rules-heading">
        <header className={s.sectionHead}>
          <span className={s.sectionEyebrow}>
            <Target size={14} aria-hidden="true" /> How it works
          </span>
          <h2 id="rules-heading" className={s.sectionTitle}>
            Rules & scoring
          </h2>
          <p className={s.sectionCopy}>
            Simple rules, honest tracking. Pick a pace that suits your week and return whenever you
            complete a session.
          </p>
        </header>
        <div className={s.rulesGrid}>
          <article className={s.ruleCard}>
            <span className={s.ruleLabel}>Monthly goal</span>
            <strong className={s.ruleValue}>
              {challenge.goal || 'Show up consistently this month'}
            </strong>
            <p className={s.ruleHint}>Measured across the {daysInMonth}-day Chennai calendar.</p>
          </article>
          <article className={s.ruleCard}>
            <span className={s.ruleLabel}>Daily target</span>
            <strong className={s.ruleValue}>
              {challenge.dailyTarget || 'One guided round at your pace'}
            </strong>
            <p className={s.ruleHint}>Scale down to Starter pace anytime you need a lighter day.</p>
          </article>
          <article className={s.ruleCard}>
            <span className={s.ruleLabel}>Scoring</span>
            <strong className={s.ruleValue}>
              +{QUEST_DAILY_POINTS} pts / day · +{QUEST_STREAK_BONUS} / {QUEST_STREAK_STEP}-day run
            </strong>
            <p className={s.ruleHint}>
              One check-in per calendar day. Points never drop if you skip a day.
            </p>
          </article>
        </div>
        <div className={s.ruleNotes}>
          <span>
            <ShieldCheck size={16} aria-hidden="true" /> If any movement causes pain, stop and seek
            professional assessment.
          </span>
          <span>No missed-day alerts, no public leaderboard, no fabricated counts.</span>
        </div>
      </section>

      {!expired && (
        <>
          <section id="participate" className={s.section} aria-labelledby="participate-heading">
            <header className={s.sectionHead}>
              <span className={s.sectionEyebrow}>
                <Flame size={14} aria-hidden="true" /> Participate & return
              </span>
              <h2 id="participate-heading" className={s.sectionTitle}>
                Your private check-in
              </h2>
              <p className={s.sectionCopy}>
                {accountActive
                  ? 'You are signed in, so your check-ins sync across your devices.'
                  : 'Log today right here without creating an account. Everything stays privately on this device.'}
              </p>
            </header>

            <div className={s.syncBar} data-state={accountActive ? syncState : 'local'}>
              <div className={s.syncCopy}>
                {accountActive ? (
                  syncState === 'error' ? (
                    <CloudOff size={16} aria-hidden="true" />
                  ) : (
                    <Cloud size={16} aria-hidden="true" />
                  )
                ) : (
                  <ShieldCheck size={16} aria-hidden="true" />
                )}
                <span role="status" aria-live="polite">
                  {accountActive
                    ? syncMessage ||
                      (syncState === 'syncing'
                        ? 'Syncing with your account…'
                        : syncState === 'synced' || accountUpdatedAt
                          ? 'Synced across your signed-in devices.'
                          : 'Signed in. Log today to start syncing across devices.')
                    : syncMessage || 'Saved privately on this device only.'}
                </span>
              </div>
              <div className={s.syncActions}>
                {accountActive ? (
                  syncState === 'error' ? (
                    <button type="button" className={s.ghostBtn} onClick={handleRetrySync}>
                      <RefreshCw size={15} aria-hidden="true" /> Retry sync
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={s.ghostBtn}
                      disabled={syncState === 'syncing'}
                      onClick={() => void refreshAccount(true)}
                    >
                      <RefreshCw size={15} aria-hidden="true" /> Refresh
                    </button>
                  )
                ) : (
                  <Link className={s.syncLink} href="/login">
                    Sign in to sync
                  </Link>
                )}
              </div>
            </div>

            <div className={s.trackerGrid}>
              <div className={s.card}>
                <div className={s.fieldGroup}>
                  <span className={s.fieldLabel} id="pace-label">
                    Choose your pace
                  </span>
                  <div className={s.levelRow} role="group" aria-labelledby="pace-label">
                    {QUEST_LEVELS.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={s.levelBtn}
                        aria-pressed={progress.level === item.id}
                        onClick={() => handleLevel(item.id)}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                  <p className={s.levelHint}>{levelInfo.hint}</p>
                </div>

                {drills.length > 0 && (
                  <div className={s.fieldGroup}>
                    <div className={s.drillHeader}>
                      <span className={s.fieldLabel}>Today’s drills (optional checklist)</span>
                      <span className={s.drillCount}>
                        {drillsDoneToday.length} of {drills.length} ticked
                      </span>
                    </div>
                    <ul className={s.drillList}>
                      {drills.map((drill) => (
                        <li key={drill}>
                          <label className={s.drillItem}>
                            <input
                              type="checkbox"
                              checked={drillsDoneToday.includes(drill)}
                              onChange={() => handleToggleDrill(drill)}
                            />
                            <span>{drill}</span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {!accountActive && !storageWritable && (
                  <p className={s.storageWarn} role="status">
                    This browser blocks local storage, so check-ins cannot be saved across reloads.
                  </p>
                )}

                <div className={s.checkInRow}>
                  <p className={s.nextStep} data-done={summary.loggedToday || undefined}>
                    {summary.loggedToday ? (
                      <CheckCircle2 size={16} aria-hidden="true" />
                    ) : (
                      <Flame size={16} aria-hidden="true" />
                    )}
                    <span>{nextActionText}</span>
                  </p>
                  <button
                    type="button"
                    className={s.checkInBtn}
                    aria-pressed={summary.loggedToday}
                    onClick={handleToggleToday}
                  >
                    {summary.loggedToday ? (
                      <>
                        <CheckCircle2 size={20} aria-hidden="true" />
                        Logged today ({formatQuestDay(today)})
                      </>
                    ) : (
                      <>
                        <Check size={20} aria-hidden="true" />
                        Log today’s check-in (+{QUEST_DAILY_POINTS} pts)
                      </>
                    )}
                  </button>
                  <p className={s.statusLine} role="status" aria-live="polite">
                    {trackerStatus ||
                      (summary.loggedToday
                        ? 'Tap again only if you need to undo today’s check-in.'
                        : accountActive
                          ? 'One tap saves today to your account.'
                          : 'One tap records today in your browser only.')}
                  </p>
                </div>
              </div>

              <div className={s.card}>
                <div
                  className={s.progressSummary}
                  role="group"
                  aria-label="Your monthly quest totals"
                >
                  <div className={s.progressHead}>
                    <div className={s.progressTitle}>
                      <span className={s.fieldLabel}>{monthLabel} progress</span>
                      <strong>
                        {summary.totalDays} of {daysInMonth} days
                      </strong>
                    </div>
                    <span
                      className={s.progressBadge}
                      data-done={summary.loggedToday || monthComplete || undefined}
                    >
                      {completionBadge}
                    </span>
                  </div>

                  <div className={s.meterWrap}>
                    <div
                      className={s.meter}
                      role="progressbar"
                      aria-label={`${monthLabel} quest progress`}
                      aria-valuemin={0}
                      aria-valuemax={daysInMonth}
                      aria-valuenow={summary.totalDays}
                    >
                      <span style={{ width: `${summary.completionPct}%` }} />
                    </div>
                    <div className={s.meterHead}>
                      <span>{summary.completionPct}% complete</span>
                      <span>best run {summary.bestStreak}d</span>
                    </div>
                  </div>

                  <div className={s.statGrid}>
                    <div className={s.statTile}>
                      <span>Points</span>
                      <strong>{summary.score}</strong>
                    </div>
                    <div className={s.statTile}>
                      <span>Current run</span>
                      <strong>{summary.currentStreak}d</strong>
                    </div>
                    <div className={s.statTile}>
                      <span>Next bonus</span>
                      <strong>{summary.daysToNextBonus}d</strong>
                    </div>
                  </div>
                </div>

                <details className={s.calendarDisclosure}>
                  <summary>
                    <span>Edit past days in {monthLabel}</span>
                    <ChevronDown size={18} aria-hidden="true" />
                  </summary>
                  <p className={s.fineNote}>
                    Only past days and today can be toggled. Future days stay locked.
                  </p>
                  <div className={s.dayGrid} role="group" aria-label={`${monthLabel} days`}>
                    {monthDays.map((day) => {
                      const dayNum = Number(day.slice(-2));
                      const future = day > today;
                      const done = progress.checkedDays.includes(day);
                      return (
                        <button
                          key={day}
                          type="button"
                          className={s.dayBtn}
                          aria-pressed={done}
                          aria-label={`${formatQuestDay(day)}${done ? ', logged' : ''}${day === today ? ', today' : ''}`}
                          data-today={day === today || undefined}
                          disabled={future}
                          onClick={() => handleToggleDay(day)}
                        >
                          {dayNum}
                        </button>
                      );
                    })}
                  </div>
                </details>

                <details className={s.calendarDisclosure}>
                  <summary>
                    <span>Return reminder (.ics)</span>
                    <ChevronDown size={18} aria-hidden="true" />
                  </summary>
                  <div className={s.reminderBody}>
                    <span className={s.fieldLabel} id="reminder-slot-label">
                      Set a self-guided return reminder
                    </span>
                    <div className={s.slotRow} role="group" aria-labelledby="reminder-slot-label">
                      {QUEST_REMINDER_SLOTS.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className={s.slotBtn}
                          aria-pressed={reminderSlot === item.id}
                          onClick={() => setReminderSlot(item.id)}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                    <button type="button" className={s.ghostBtn} onClick={handleDownloadReminder}>
                      <CalendarPlus size={16} aria-hidden="true" /> Save calendar reminder (.ics)
                    </button>
                    <p className={s.fineNote}>
                      Bookmark this page to return each day. Reminders are personal calendar
                      entries, not studio bookings.
                    </p>
                  </div>
                </details>

                <div className={s.resetRow}>
                  {confirmReset ? (
                    <div className={s.resetConfirm}>
                      <span>
                        {accountActive
                          ? `Clear all ${monthLabel} check-ins from your account?`
                          : `Clear all ${monthLabel} check-ins on this device?`}
                      </span>
                      <button type="button" className={s.ghostBtn} onClick={handleReset}>
                        {accountActive ? 'Reset synced progress' : 'Reset on this device'}
                      </button>
                      <button
                        type="button"
                        className={s.ghostBtn}
                        onClick={() => setConfirmReset(false)}
                      >
                        Keep progress
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className={s.ghostBtn}
                      disabled={
                        summary.totalDays === 0 &&
                        drillsDoneToday.length === 0 &&
                        progress.level === emptyQuestProgress(month).level
                      }
                      onClick={() => setConfirmReset(true)}
                    >
                      <RotateCcw size={15} aria-hidden="true" />{' '}
                      {accountActive ? 'Reset synced tracker' : 'Reset local tracker'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </section>

          <section id="invite" className={s.section} aria-labelledby="invite-heading">
            <div className={s.inviteCard}>
              <div className={s.inviteCopy}>
                <span className={s.sectionEyebrow}>
                  <Share2 size={14} aria-hidden="true" /> Invite a friend
                </span>
                <h2 id="invite-heading" className={s.sectionTitle}>
                  Share the quest, keep your data private
                </h2>
                <p className={s.sectionCopy}>
                  Your invite sends only the public challenge link for {monthLabel} with an
                  anonymous referral tag so the studio knows it came from a friend. Preview the
                  exact URL and message before you share.
                </p>
                <ul className={s.privacyChips} aria-label="What is excluded from shared links">
                  <li>
                    <ShieldCheck size={14} aria-hidden="true" /> No name or phone
                  </li>
                  <li>
                    <ShieldCheck size={14} aria-hidden="true" /> No score or streak
                  </li>
                  <li>
                    <ShieldCheck size={14} aria-hidden="true" /> No health details
                  </li>
                </ul>
              </div>

              <div className={s.sharePreview}>
                <label className={s.fieldLabel} htmlFor="quest-share-url">
                  Public invite link
                </label>
                <input
                  ref={shareInputRef}
                  id="quest-share-url"
                  className={s.shareUrl}
                  readOnly
                  value={shareUrl}
                  onFocus={(e) => e.currentTarget.select()}
                />
                <p className={s.shareMsg}>{shareText}</p>
                <div className={s.shareActions}>
                  {canNativeShare && (
                    <button type="button" className={s.limeBtn} onClick={handleNativeShare}>
                      <Share2 size={16} aria-hidden="true" /> Share invite
                    </button>
                  )}
                  <button type="button" className={s.ghostBtn} onClick={handleCopyInvite}>
                    <Copy size={16} aria-hidden="true" /> Copy invite link
                  </button>
                  <a
                    className={s.whatsappBtn}
                    href={whatsAppInviteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <MessageCircle size={16} aria-hidden="true" /> Share on WhatsApp
                  </a>
                </div>
                {shareStatus && (
                  <p className={s.fineNote} role="status" aria-live="polite">
                    {shareStatus}
                  </p>
                )}
              </div>
            </div>
          </section>
        </>
      )}

      <section className={s.section} aria-labelledby="steps-heading">
        <header className={s.sectionHead}>
          <span className={s.sectionEyebrow}>First coached visit</span>
          <h2 id="steps-heading" className={s.sectionTitle}>
            What happens if you request a coach
          </h2>
        </header>
        <ol className={s.steps}>
          <li>
            <strong>Pick a goal</strong>Tell us what you’d like to do more easily, like climbing
            stairs or carrying groceries.
          </li>
          <li>
            <strong>Try it with a coach</strong>Your coach adapts the challenge to you. Try one tip
            together or ask for another option.
          </li>
          <li>
            <strong>Take your tip home</strong>Agree when to try it again. Ask about personal
            coaching or keep going solo.
          </li>
        </ol>
      </section>

      {!expired && (
        <section id="coaching" className={s.coachingCard} aria-labelledby="coaching-heading">
          <div className={s.coachingCopy}>
            <span className={s.coachingEyebrow}>Optional 1-on-1 coaching</span>
            <h2 id="coaching-heading">Want help tailoring this quest?</h2>
            <p>
              Request a free introductory quest session in Saligramam or live online. A coach
              reviews your request and calls to confirm availability — submitting the form does not
              reserve a slot automatically.
            </p>
            <TrialButton className={s.limeBtn} quest={questPayload}>
              Request coaching <ArrowUpRight size={19} aria-hidden="true" />
            </TrialButton>
            <div className={s.coachingLinks}>
              <Link href="/coaches">Meet the coaches</Link>
              <Link href="/scan">Free fitness check</Link>
              <a
                href={whatsappLink(
                  `Hi Geez Squad! I would like to ask about the ${monthLabel} quest: ${challenge.title}.`,
                )}
                target="_blank"
                rel="noopener noreferrer"
              >
                Ask on WhatsApp
              </a>
            </div>
          </div>

          <ol className={s.flowSteps} aria-label="How a coaching request becomes an appointment">
            <li>
              <span>1</span> Request sent (your place is pending)
            </li>
            <li>
              <span>2</span> Studio calls to check timing & level
            </li>
            <li>
              <span>3</span> Confirmed appointment agreed together
            </li>
          </ol>
        </section>
      )}

      {!expired && nextChallenge && (
        <aside className={s.nextCard} aria-label="Coming next month">
          <div>
            <span className={s.sectionEyebrow}>Coming next month</span>
            <strong>{nextChallenge.title}</strong>
            <p>{nextChallenge.tagline || nextChallenge.goal}</p>
          </div>
          <Link className={s.ghostBtn} href="/explore?view=stories#challenges">
            See all challenges <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
        </aside>
      )}
    </div>
  );
}
