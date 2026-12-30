'use client';
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, History, RefreshCw } from 'lucide-react';
import { fetchJson } from '@/lib/client';
import {
  exerciseDefinition,
  limbModeLabel,
  usesHoldTime,
  type ExerciseDefinition,
} from '@/lib/exercise-library';
import type { PlanHistoryResponse, PlanVersionView } from '@/lib/plan-history';
import type { Block } from '@/lib/types';
import { useTimeFormat } from './time-provider';
import s from './plan-history.module.css';

type LoadedState = {
  userId: string;
  versions: PlanVersionView[];
  customExercises: ExerciseDefinition[];
  nextCursor: string | null;
};

function mergeCustomExercises(
  existing: ExerciseDefinition[],
  incoming: ExerciseDefinition[],
): ExerciseDefinition[] {
  const byId = new Map(existing.map((item) => [item.id, item]));
  for (const item of incoming) byId.set(item.id, item);
  return [...byId.values()];
}

function mergeVersions(existing: PlanVersionView[], incoming: PlanVersionView[]) {
  const seen = new Set(existing.map((item) => item.id));
  return [...existing, ...incoming.filter((item) => !seen.has(item.id))];
}

function formatPrescription(block: Block, customExercises: ExerciseDefinition[]): string {
  const unit =
    block.targetUnit === 'seconds' || usesHoldTime(block.exercise, customExercises) ? 's' : 'reps';
  const parts = [`${block.sets} × ${block.reps} ${unit}`];
  if (block.loadKg !== undefined) {
    const basis =
      block.loadBasis === 'per-hand' ? ' per hand' : block.loadBasis === 'total' ? ' total' : '';
    parts.push(`${block.loadKg} kg${basis}`);
  }
  if (block.armMode) parts.push(limbModeLabel(block.exercise, block.armMode));
  if (block.rest > 0) parts.push(`${block.rest} s rest`);
  return parts.join(' · ');
}

export function PlanHistory({ userId }: { userId: string }) {
  const { timeZone, timeLabel } = useTimeFormat();
  const [loaded, setLoaded] = useState<LoadedState | null>(null);
  const [failure, setFailure] = useState<{ userId: string; message: string } | null>(null);
  const [moreError, setMoreError] = useState<{ userId: string; message: string } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [revision, setRevision] = useState(0);
  const moreAbortRef = useRef<AbortController | null>(null);
  const activeUserRef = useRef(userId);

  useEffect(() => {
    activeUserRef.current = userId;
    moreAbortRef.current?.abort();
    moreAbortRef.current = null;
    if (!userId) return;
    const controller = new AbortController();
    fetchJson<PlanHistoryResponse>(`/api/plan-history?userId=${encodeURIComponent(userId)}`, {
      signal: controller.signal,
    })
      .then((result) => {
        if (controller.signal.aborted) return;
        setLoaded({
          userId,
          versions: result.versions,
          customExercises: result.customExercises,
          nextCursor: result.nextCursor,
        });
        setFailure(null);
        setMoreError(null);
        setLoadingMore(false);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        setFailure({
          userId,
          message: error instanceof Error ? error.message : 'Plan history could not load.',
        });
        setLoadingMore(false);
      });
    return () => {
      controller.abort();
      moreAbortRef.current?.abort();
      moreAbortRef.current = null;
    };
  }, [userId, revision]);

  const current = loaded?.userId === userId ? loaded : null;
  const error = failure?.userId === userId ? failure.message : '';
  const paginationError = moreError?.userId === userId ? moreError.message : '';

  const formatDateTime = (iso: string) => {
    const date = new Date(iso).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone,
    });
    return `${date} · ${timeLabel(iso)}`;
  };

  async function loadMore() {
    if (!current?.nextCursor || loadingMore) return;
    moreAbortRef.current?.abort();
    const controller = new AbortController();
    moreAbortRef.current = controller;
    const requestUserId = userId;
    const cursor = current.nextCursor;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const result = await fetchJson<PlanHistoryResponse>(
        `/api/plan-history?userId=${encodeURIComponent(requestUserId)}&cursor=${encodeURIComponent(cursor)}`,
        { signal: controller.signal },
      );
      if (controller.signal.aborted || activeUserRef.current !== requestUserId) return;
      setLoaded((prev) => {
        if (!prev || prev.userId !== requestUserId) return prev;
        return {
          userId: requestUserId,
          versions: mergeVersions(prev.versions, result.versions),
          customExercises: mergeCustomExercises(prev.customExercises, result.customExercises),
          nextCursor: result.nextCursor,
        };
      });
    } catch (err) {
      if (controller.signal.aborted || activeUserRef.current !== requestUserId) return;
      setMoreError({
        userId: requestUserId,
        message: err instanceof Error ? err.message : 'Earlier versions could not load.',
      });
    } finally {
      if (moreAbortRef.current === controller) {
        moreAbortRef.current = null;
        setLoadingMore(false);
      }
    }
  }

  return (
    <section className={s.panel} aria-label="Plan history">
      <div className={s.header}>
        <div className={s.heading}>
          <History size={18} aria-hidden="true" />
          <h3>Plan history</h3>
        </div>
        <button
          type="button"
          className={s.iconButton}
          aria-label="Refresh plan history"
          onClick={() => setRevision((n) => n + 1)}
          disabled={!userId}
        >
          <RefreshCw size={16} aria-hidden="true" />
        </button>
      </div>
      <p className={s.subtitle}>
        Dated snapshots captured when a workout plan is assigned. Later plan edits or removals do
        not change past entries.
      </p>

      {!userId ? (
        <div className={s.empty}>
          <strong>No member selected</strong>
          Select a member to view dated workout plan snapshots.
        </div>
      ) : error && !current ? (
        <div className={s.errorBox} role="alert">
          <p>{error}</p>
          <button
            type="button"
            className={s.actionButton}
            onClick={() => setRevision((n) => n + 1)}
          >
            Retry
          </button>
        </div>
      ) : !current ? (
        <p className={s.status} role="status">
          Loading plan history…
        </p>
      ) : current.versions.length === 0 ? (
        <div className={s.empty}>
          <strong>No plan versions yet</strong>
          Dated snapshots appear here whenever a workout plan is assigned.
        </div>
      ) : (
        <>
          {error && (
            <div className={s.errorBox} role="alert">
              <p>{error}</p>
              <button
                type="button"
                className={s.actionButton}
                onClick={() => setRevision((n) => n + 1)}
              >
                Retry
              </button>
            </div>
          )}
          <ol className={s.list}>
            {current.versions.map((version, index) => {
              const totalSets = version.blocks.reduce((sum, block) => sum + block.sets, 0);
              return (
                <li key={version.id} className={s.item}>
                  <details className={s.details} open={index === 0}>
                    <summary className={s.summary}>
                      <span className={s.summaryMain}>
                        <span className={s.titleRow}>
                          <span className={s.planName}>{version.name}</span>
                          {version.current && <span className={s.currentBadge}>Current</span>}
                        </span>
                        <span className={s.meta}>
                          <time dateTime={version.assignedAt}>
                            {formatDateTime(version.assignedAt)}
                          </time>{' '}
                          · Assigned by {version.assignedByName}
                        </span>
                      </span>
                      <span className={s.summarySide}>
                        {version.blocks.length}{' '}
                        {version.blocks.length === 1 ? 'exercise' : 'exercises'} · {totalSets}{' '}
                        {totalSets === 1 ? 'set' : 'sets'}
                        <ChevronDown size={16} className={s.chevron} aria-hidden="true" />
                      </span>
                    </summary>
                    <ul className={s.blocks}>
                      {version.blocks.length === 0 ? (
                        <li className={s.block}>
                          <span className={s.blockMeta}>No exercise blocks recorded.</span>
                        </li>
                      ) : (
                        version.blocks.map((block, blockIndex) => (
                          <li key={block.id ?? `${version.id}:${blockIndex}`} className={s.block}>
                            <span className={s.blockName}>
                              {exerciseDefinition(block.exercise, current.customExercises).name}
                            </span>
                            <span className={s.blockMeta}>
                              {formatPrescription(block, current.customExercises)}
                            </span>
                          </li>
                        ))
                      )}
                    </ul>
                  </details>
                </li>
              );
            })}
          </ol>
          {paginationError && (
            <div className={s.errorBox} role="alert">
              <p>{paginationError}</p>
              <button
                type="button"
                className={s.actionButton}
                onClick={loadMore}
                disabled={loadingMore}
              >
                Retry
              </button>
            </div>
          )}
          {current.nextCursor && (
            <div className={s.footer}>
              <button
                type="button"
                className={s.actionButton}
                onClick={loadMore}
                disabled={loadingMore}
              >
                {loadingMore ? 'Loading…' : 'Show earlier versions'}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
