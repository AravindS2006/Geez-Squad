'use client';
import { useEffect, useRef, useState } from 'react';
import {
  SOURCE_META,
  type ActivitySourceBucket,
  type CheckInTrends,
  type ComparisonItem,
  type MeasurementBucket,
  type SourceBreakdownResult,
} from '@/lib/progress-visuals';
import s from './progress-charts.module.css';

const SOURCE_ORDER: MeasurementBucket[] = ['camera', 'manual', 'legacy'];

const swatchClass: Record<MeasurementBucket, string> = {
  camera: s.swatchCamera,
  manual: s.swatchManual,
  legacy: s.swatchLegacy,
};

const segClass: Record<MeasurementBucket, string> = {
  camera: s.segCamera,
  manual: s.segManual,
  legacy: s.segLegacy,
};

function showLabel(index: number, length: number, every: number) {
  if (index === length - 1) return true;
  return index % every === 0 && length - 1 - index >= Math.ceil(every / 2);
}

function formatBucketDetail(b: ActivitySourceBucket) {
  const parts: string[] = [];
  if (b.cameraSets > 0) parts.push(`${b.cameraMinutes}m camera`);
  if (b.manualSets > 0) parts.push(`${b.manualMinutes}m manual`);
  if (b.legacySets > 0) parts.push(`${b.legacyMinutes}m legacy`);
  return parts.length ? parts.join(' · ') : 'No saved sets';
}

/**
 * Stacked daily/weekly active-minutes chart segmented honestly by recorded
 * measurement source (camera beta, manual/timed, legacy unspecified).
 * Keyboard-focusable bars update the inline inspector; a visually hidden table
 * exposes every bucket to screen readers.
 */
export function StackedActivityChart({
  buckets,
  peakKey,
  caption,
  height = 176,
}: {
  buckets: ActivitySourceBucket[];
  peakKey?: string | null;
  caption: string;
  height?: number;
}) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const max = Math.max(1, ...buckets.map((b) => b.totalMinutes));
  const timeline = useRef<HTMLDivElement>(null);
  const latest = buckets.at(-1)?.key;
  useEffect(() => {
    const element = timeline.current;
    if (element) element.scrollLeft = element.scrollWidth;
  }, [latest, buckets.length]);
  const active =
    buckets.find((b) => b.key === selectedKey) ?? buckets.find((b) => b.key === peakKey) ?? null;
  const presentSources = SOURCE_ORDER.filter((src) =>
    buckets.some((b) =>
      src === 'camera' ? b.cameraSets > 0 : src === 'manual' ? b.manualSets > 0 : b.legacySets > 0,
    ),
  );

  return (
    <div className={s.activityWrap}>
      <div className={s.chartTopRow}>
        <div className={s.legendInline} aria-label="Chart source legend">
          {(presentSources.length ? presentSources : SOURCE_ORDER.slice(0, 2)).map((src) => (
            <span key={src} className={s.legendItem} title={SOURCE_META[src].description}>
              <i className={`${s.swatch} ${swatchClass[src]}`} aria-hidden="true" />
              {SOURCE_META[src].label}
            </span>
          ))}
        </div>
        {active && (
          <div className={s.inspectorBar} role="status" aria-live="polite">
            <span>
              <strong>{active.label}</strong> · {active.totalMinutes} min ({active.totalSets}{' '}
              {active.totalSets === 1 ? 'set' : 'sets'})
            </span>
            <span>{formatBucketDetail(active)}</span>
          </div>
        )}
      </div>

      <figure className={s.figure}>
        <div className={s.timeline} ref={timeline}>
          <div style={{ minWidth: 38 + buckets.length * 51 }}>
            <div className={s.plot} style={{ height }} role="group" aria-label="Activity bars">
              {[1, 0.5].map((tick) => (
                <span
                  key={tick}
                  className={s.gridLine}
                  style={{ bottom: `${tick * 100}%` }}
                  aria-hidden
                >
                  <em>{Math.round(max * tick)}m</em>
                </span>
              ))}
              {buckets.map((b) => {
                const pct = b.totalMinutes > 0 ? Math.max(3, (b.totalMinutes / max) * 100) : 0;
                const totalForShare = b.totalMinutes || 1;
                const cameraShare = (b.cameraMinutes / totalForShare) * 100;
                const manualShare = (b.manualMinutes / totalForShare) * 100;
                const legacyShare = (b.legacyMinutes / totalForShare) * 100;
                const isPeak = !!peakKey && b.key === peakKey && b.totalMinutes > 0;
                const detail = `${b.label}: ${b.totalMinutes} min across ${b.totalSets} ${b.totalSets === 1 ? 'set' : 'sets'} (${formatBucketDetail(b)})`;
                return (
                  <button
                    key={b.key}
                    type="button"
                    className={s.colBtn}
                    data-active={active?.key === b.key || undefined}
                    aria-label={detail}
                    title={detail}
                    onMouseEnter={() => setSelectedKey(b.key)}
                    onFocus={() => setSelectedKey(b.key)}
                    onClick={() => setSelectedKey(b.key)}
                  >
                    {b.totalMinutes > 0 ? (
                      <span className={s.stack} style={{ height: `${pct}%` }}>
                        {isPeak && <i className={s.peakDot} aria-hidden="true" />}
                        <span className={s.stackInner}>
                          {b.cameraMinutes > 0 && (
                            <span
                              className={`${s.seg} ${segClass.camera}`}
                              style={{ height: `${cameraShare}%` }}
                            />
                          )}
                          {b.manualMinutes > 0 && (
                            <span
                              className={`${s.seg} ${segClass.manual}`}
                              style={{ height: `${manualShare}%` }}
                            />
                          )}
                          {b.legacyMinutes > 0 && (
                            <span
                              className={`${s.seg} ${segClass.legacy}`}
                              style={{ height: `${legacyShare}%` }}
                            />
                          )}
                        </span>
                      </span>
                    ) : (
                      <span className={s.emptyBar} aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
            <div className={s.axis} aria-hidden="true">
              {buckets.map((b, i) => (
                <span key={b.key}>{showLabel(i, buckets.length, 2) ? b.label : ''}</span>
              ))}
            </div>
          </div>
        </div>
        <figcaption className={s.caption}>{caption}</figcaption>
        <div className={s.srOnly}>
          <table>
            <caption>{caption}</caption>
            <thead>
              <tr>
                <th scope="col">Period</th>
                <th scope="col">Total minutes</th>
                <th scope="col">Camera minutes</th>
                <th scope="col">Manual minutes</th>
                <th scope="col">Legacy minutes</th>
                <th scope="col">Sets</th>
              </tr>
            </thead>
            <tbody>
              {buckets.map((b) => (
                <tr key={b.key}>
                  <th scope="row">{b.label}</th>
                  <td>{b.totalMinutes}m</td>
                  <td>{b.cameraMinutes}m</td>
                  <td>{b.manualMinutes}m</td>
                  <td>{b.legacyMinutes}m</td>
                  <td>{b.totalSets}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </figure>
    </div>
  );
}

/** Proportional breakdown strip separating camera, manual/timed, and legacy sets. */
export function SourceMixStrip({
  breakdown,
  note,
}: {
  breakdown: SourceBreakdownResult;
  note?: string;
}) {
  const present = breakdown.items.filter((item) => item.sets > 0);
  if (!present.length) return null;
  return (
    <div className={s.sourceMix} aria-label="Measurement source breakdown">
      <div
        className={s.sourceMixBar}
        role="img"
        aria-label={present
          .map((i) => `${SOURCE_META[i.source].shortLabel}: ${i.sharePercent}%`)
          .join(', ')}
      >
        {present.map((item) => (
          <span
            key={item.source}
            className={segClass[item.source]}
            style={{ width: `${Math.max(4, (item.sets / breakdown.totalSets) * 100)}%` }}
            title={`${SOURCE_META[item.source].label}: ${item.sets} sets (${item.sharePercent}%)`}
          />
        ))}
      </div>
      <ul className={s.sourceMixList}>
        {present.map((item) => (
          <li
            key={item.source}
            className={s.sourceMixRow}
            title={SOURCE_META[item.source].description}
          >
            <span className={s.legendItem}>
              <i className={`${s.swatch} ${swatchClass[item.source]}`} aria-hidden="true" />
              {SOURCE_META[item.source].label}
            </span>
            <b>
              {item.sets} {item.sets === 1 ? 'set' : 'sets'} · {item.sharePercent}%
            </b>
          </li>
        ))}
      </ul>
      {note && <span className={s.readinessSub}>{note}</span>}
    </div>
  );
}

/** Compact circular progress indicator; shows "—" when denominator is missing/null. */
export function ProgressRing({
  value,
  label,
  tone = 'success',
}: {
  value: number | null;
  label: string;
  tone?: 'success' | 'warn' | 'brand';
}) {
  const r = 19;
  const c = 2 * Math.PI * r;
  const clamped = value === null ? 0 : Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div
      className={s.ringWrap}
      role="img"
      aria-label={value === null ? `${label}: no saved sets` : `${label}: ${clamped}%`}
    >
      <svg viewBox="0 0 46 46" className={s.ringSvg} aria-hidden="true">
        <circle cx="23" cy="23" r={r} className={s.ringTrack} />
        {value !== null && (
          <circle
            cx="23"
            cy="23"
            r={r}
            className={s.ringArc}
            data-tone={tone}
            strokeDasharray={c}
            strokeDashoffset={c * (1 - clamped / 100)}
          />
        )}
      </svg>
      <span className={s.ringText} aria-hidden="true">
        {value === null ? '—' : `${clamped}%`}
      </span>
    </div>
  );
}

/** Slim horizontal progress bar with accessible role. */
export function MiniProgressBar({
  value,
  label,
  tone,
}: {
  value: number | null;
  label: string;
  tone?: 'good' | 'mid' | 'low' | 'blue';
}) {
  const pct = value === null ? 0 : Math.max(0, Math.min(100, Math.round(value)));
  const resolved = tone ?? (pct >= 80 ? 'good' : pct >= 55 ? 'mid' : 'low');
  return (
    <div className={s.meterWrap}>
      <div
        className={s.meterTrack}
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value === null ? undefined : pct}
      >
        {value !== null && (
          <span
            className={s.meterFill}
            data-tone={resolved === 'good' ? undefined : resolved}
            style={{ width: `${Math.max(pct > 0 ? 4 : 0, pct)}%` }}
          />
        )}
      </div>
    </div>
  );
}

/**
 * Lightweight SVG trend line with explicit breaks across null (missing) points.
 * Never fabricates a line from missing values or invents a slope from one point.
 */
export function SparkLine({
  label,
  values,
  unit = '',
  color = 'var(--brand)',
  minBound,
  maxBound,
  reference,
  height = 44,
}: {
  label: string;
  values: (number | null)[];
  unit?: string;
  color?: string;
  minBound?: number;
  maxBound?: number;
  reference?: number;
  height?: number;
}) {
  const valid = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (!valid.length) return null;
  const width = 200;
  const padX = 5;
  const padY = 6;
  const lo = minBound ?? Math.min(...valid, reference ?? Infinity);
  const hi = maxBound ?? Math.max(...valid, reference ?? -Infinity);
  const span = hi - lo || 1;
  const xAt = (i: number) =>
    values.length === 1 ? width / 2 : padX + (i / (values.length - 1)) * (width - padX * 2);
  const yAt = (v: number) => padY + (1 - (v - lo) / span) * (height - padY * 2);

  // Build disconnected polyline segments so null gaps stay visibly empty.
  const segments: { x: number; y: number; v: number; i: number }[][] = [];
  let current: { x: number; y: number; v: number; i: number }[] = [];
  values.forEach((v, i) => {
    if (typeof v === 'number' && Number.isFinite(v)) {
      current.push({ x: xAt(i), y: yAt(v), v, i });
    } else if (current.length) {
      segments.push(current);
      current = [];
    }
  });
  if (current.length) segments.push(current);

  const latest = valid[valid.length - 1];
  const first = valid[0];
  const delta = valid.length >= 2 ? Math.round((latest - first) * 10) / 10 : null;
  const fmt = (n: number) => `${Math.round(n * 10) / 10}${unit}`;
  const refY = reference !== undefined ? yAt(reference) : null;

  return (
    <div className={s.sparkBox}>
      <div className={s.sparkHead}>
        <span>{label}</span>
        <strong>
          {fmt(latest)}
          {delta !== null && delta !== 0
            ? ` (${delta > 0 ? '+' : ''}${Math.round(delta * 10) / 10}${unit})`
            : ''}
        </strong>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className={s.sparkSvg}
        role="img"
        aria-label={`${label}: ${valid.map(fmt).join(', ')}`}
      >
        {refY !== null && (
          <line x1={padX} x2={width - padX} y1={refY} y2={refY} className={s.sparkRef} />
        )}
        {segments.map((seg, idx) => {
          const line = seg.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
          const area =
            seg.length >= 2
              ? `${seg[0].x.toFixed(1)},${(height - padY).toFixed(1)} ${line} ${seg[seg.length - 1].x.toFixed(1)},${(height - padY).toFixed(1)}`
              : null;
          return (
            <g key={idx}>
              {area && <polygon points={area} fill={color} className={s.sparkArea} />}
              {seg.length >= 2 && <polyline points={line} stroke={color} className={s.sparkLine} />}
              {seg.map((p) => (
                <circle
                  key={p.i}
                  cx={p.x}
                  cy={p.y}
                  r={p.i === values.length - 1 || seg.length === 1 ? 3 : 2}
                  fill={color}
                  className={s.sparkDot}
                />
              ))}
            </g>
          );
        })}
      </svg>
      <div className={s.sparkMeta}>
        <span>{valid.length} logged</span>
        <span>
          range {fmt(Math.min(...valid))}–{fmt(Math.max(...valid))}
        </span>
      </div>
    </div>
  );
}

/** Multi-metric mini bar strip for trainee check-in & recovery trends. */
export function ReadinessStrip({ trends }: { trends: CheckInTrends }) {
  if (!trends.points.length) return null;
  const recent = trends.points.slice(-10);
  const cards: {
    key: string;
    label: string;
    unit: string;
    max: number;
    values: (number | null)[];
    stats: { average: number | null; count: number; total: number; latest: number | null };
    tone: (v: number) => 'good' | 'warn' | 'alert' | 'blue' | undefined;
  }[] = [
    {
      key: 'energy',
      label: 'Energy',
      unit: '/5',
      max: 5,
      values: recent.map((p) => p.energy),
      stats: trends.energy,
      tone: (v) => (v >= 4 ? 'good' : v <= 2 ? 'alert' : 'warn'),
    },
    {
      key: 'soreness',
      label: 'Soreness',
      unit: '/5',
      max: 5,
      values: recent.map((p) => p.soreness),
      stats: trends.soreness,
      tone: (v) => (v >= 4 ? 'alert' : v === 3 ? 'warn' : 'good'),
    },
    {
      key: 'sleep',
      label: 'Sleep',
      unit: 'h',
      max: Math.max(9, ...recent.map((p) => p.sleepHours ?? 0)),
      values: recent.map((p) => p.sleepHours),
      stats: trends.sleepHours,
      tone: () => 'blue',
    },
    {
      key: 'effort',
      label: 'Effort',
      unit: '/10',
      max: 10,
      values: recent.map((p) => p.effort),
      stats: trends.effort,
      tone: (v) => (v >= 9 ? 'warn' : undefined),
    },
  ];
  const visible = cards.filter((c) => c.stats.count > 0);
  if (!visible.length) return null;

  return (
    <div className={s.readinessGrid} aria-label="Check-in readiness trends">
      {visible.map((card) => (
        <div key={card.key} className={s.readinessCard}>
          <div className={s.readinessLabel}>
            <span>{card.label}</span>
            <strong>{card.stats.latest === null ? '—' : `${card.stats.latest}${card.unit}`}</strong>
          </div>
          <div className={s.miniBars} aria-hidden="true">
            {card.values.map((v, idx) =>
              v === null ? (
                <span key={idx} className={s.miniBarEmpty} title="Not reported" />
              ) : (
                <span
                  key={idx}
                  className={s.miniBar}
                  data-tone={card.tone(v)}
                  style={{ height: `${Math.max(12, Math.min(100, (v / card.max) * 100))}%` }}
                  title={`${recent[idx].label}: ${v}${card.unit}`}
                />
              ),
            )}
          </div>
          <span className={s.readinessSub}>
            avg {card.stats.average ?? '—'}
            {card.stats.average !== null ? card.unit : ''} · {card.stats.count}/{card.stats.total}{' '}
            logged
          </span>
        </div>
      ))}
    </div>
  );
}

/** Paired horizontal bars comparing two periods (current vs previous). */
export function ComparisonBars({
  items,
  currentLabel = 'This week',
  previousLabel = 'Last week',
}: {
  items: ComparisonItem[];
  currentLabel?: string;
  previousLabel?: string;
}) {
  if (!items.length) return null;
  return (
    <div className={s.compareList} aria-label={`${currentLabel} compared with ${previousLabel}`}>
      <div className={s.legendInline} aria-hidden="true">
        <span className={s.legendItem}>
          <i className={`${s.swatch} ${s.compareCurrent}`} />
          {currentLabel}
        </span>
        <span className={s.legendItem}>
          <i className={`${s.swatch} ${s.comparePrevious}`} />
          {previousLabel}
        </span>
      </div>
      {items.map((item) => {
        const cur = item.current;
        const prev = item.previous;
        const max = Math.max(1, cur ?? 0, prev ?? 0);
        const delta = cur !== null && prev !== null ? Math.round((cur - prev) * 10) / 10 : null;
        const fmt = (v: number | null) =>
          v === null ? '—' : `${item.prefix ?? ''}${v}${item.unit}`;
        const tone = delta === null || delta === 0 ? undefined : delta > 0 ? 'up' : 'down';
        return (
          <div key={item.key} className={s.compareRow} title={item.hint}>
            <div className={s.compareHead}>
              <span>{item.label}</span>
              <div className={s.compareValues}>
                <strong>{fmt(cur)}</strong>
                <span>vs {fmt(prev)}</span>
                {delta !== null && (
                  <em className={s.compareDelta} data-tone={tone}>
                    {delta === 0 ? 'Same' : `${delta > 0 ? '+' : ''}${delta}${item.unit}`}
                  </em>
                )}
              </div>
            </div>
            <div className={s.compareTracks} aria-hidden="true">
              <div className={s.compareTrack}>
                {cur !== null && cur > 0 && (
                  <span
                    className={s.compareCurrent}
                    style={{ width: `${Math.max(3, (cur / max) * 100)}%` }}
                  />
                )}
              </div>
              <div className={s.compareTrack}>
                {prev !== null && prev > 0 && (
                  <span
                    className={s.comparePrevious}
                    style={{ width: `${Math.max(3, (prev / max) * 100)}%` }}
                  />
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** 5-dot discrete scale meter (used for readiness energy/soreness). */
export function DotScale({
  value,
  max = 5,
  label,
  tone = 'default',
}: {
  value: number;
  max?: number;
  label: string;
  tone?: 'default' | 'good' | 'warn' | 'alert';
}) {
  return (
    <span className={s.dotScale} role="img" aria-label={`${label}: ${value} of ${max}`}>
      {Array.from({ length: max }, (_, i) => (
        <i
          key={i}
          className={s.dot}
          data-on={i < value || undefined}
          data-tone={tone === 'default' ? undefined : tone}
          aria-hidden="true"
        />
      ))}
    </span>
  );
}
