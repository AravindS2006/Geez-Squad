'use client';
/**
 * Administration → Site traffic: how many people visit the public site, who is on it now,
 * where they come from, how far they get, which videos they watch and what turns a visit into
 * an enquiry, with plain-language insights on top. Anonymous and cookie-free (see
 * src/lib/site-analytics.ts). The demo workspace shows a fixed sample.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Eye,
  Lightbulb,
  MessageCircle,
  Percent,
  RefreshCw,
  ShieldCheck,
  Timer,
  TrendingDown,
  TrendingUp,
  Users,
} from 'lucide-react';
import { fetchJson } from '@/lib/client';
import {
  buildSiteReport,
  hourLabel,
  RANGES,
  sampleSiteRaw,
  weekdayLabel,
  type Insight,
  type RangeDays,
  type Ranked,
  type SiteReport,
} from '@/lib/site-analytics';
import { BarChart } from './primitives/bar-chart';
import { PageHeading } from './ui';
import s from './site-traffic.module.css';

type Loaded = { report: SiteReport; landing: boolean; at: string };

const number = (value: number) => value.toLocaleString('en-IN');
const percent = (value: number) => `${Math.round(value * 100)}%`;
const duration = (seconds: number) =>
  seconds >= 60 ? `${Math.floor(seconds / 60)}m ${seconds % 60}s` : `${seconds}s`;
const shortDay = (day: string) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
    new Date(`${day}T12:00:00Z`),
  );
/** "🇮🇳" for "IN". */
const flag = (code: string) =>
  /^[A-Z]{2}$/.test(code)
    ? String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65))
    : '🌐';
const regions = (() => {
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' });
  } catch {
    return null;
  }
})();
const countryName = (code: string) =>
  /^[A-Z]{2}$/.test(code) ? (regions?.of(code) ?? code) : 'Unknown';
const zoneName = (zone: string) =>
  zone === 'Unknown' ? zone : (zone.split('/').pop() ?? zone).replace(/_/g, ' ');

export function SiteTraffic({ demo = false }: { demo?: boolean }) {
  const [days, setDays] = useState<RangeDays>(7);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    if (demo) {
      const now = new Date();
      setLoaded({
        report: buildSiteReport(sampleSiteRaw(now, days)),
        landing: true,
        at: now.toISOString(),
      });
      return;
    }
    setBusy(true);
    try {
      const data = await fetchJson<{ report: SiteReport; landing: boolean; generatedAt: string }>(
        `/api/site-analytics?days=${days}`,
      );
      setLoaded({ report: data.report, landing: data.landing, at: data.generatedAt });
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Site traffic could not be loaded.');
    } finally {
      setBusy(false);
    }
  }, [demo, days]);
  // First load, then a refresh every minute while the tab is visible (live visitors).
  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    const every = setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(every);
    };
  }, [load]);

  return (
    <div className={s.traffic}>
      <PageHeading
        eyebrow="ADMINISTRATION"
        title="Site traffic"
        text="Who visits your public site, where they come from and what turns a visit into an enquiry. Anonymous and cookie-free."
        action={
          <div className={s.ranges} role="group" aria-label="Period">
            {RANGES.map((range) => (
              <button
                key={range}
                type="button"
                aria-pressed={days === range}
                onClick={() => setDays(range)}
              >
                {range} days
              </button>
            ))}
          </div>
        }
      />
      {demo && (
        <p className="inline-notice">
          Sample numbers for the demo studio. Your own dashboard fills in as people visit your home
          page.
        </p>
      )}
      {!demo && loaded && !loaded.landing && (
        <p className="inline-notice">
          Your studio does not own the public home page on this site, so there is no traffic to show
          here.
        </p>
      )}
      {error && (
        <p className="inline-notice" role="alert">
          {error}{' '}
          <button type="button" className="text-link" onClick={() => void load()}>
            Try again
          </button>
        </p>
      )}
      {!loaded && !error && <p className={s.loading}>Loading site traffic…</p>}
      {loaded && <Report loaded={loaded} demo={demo} busy={busy} onRefresh={() => void load()} />}
    </div>
  );
}

function Report({
  loaded,
  demo,
  busy,
  onRefresh,
}: {
  loaded: Loaded;
  demo: boolean;
  busy: boolean;
  onRefresh: () => void;
}) {
  const { report } = loaded;
  return (
    <>
      <div className={s.statusRow}>
        <p className={s.live} aria-live="polite">
          <i aria-hidden="true" data-on={report.kpis.live > 0 || undefined} />
          <b>{number(report.kpis.live)}</b>
          {report.kpis.live === 1 ? ' person' : ' people'} on the site now
        </p>
        <p className={s.period}>
          {shortDay(report.from)} – {shortDay(report.to)} · updated{' '}
          {new Date(loaded.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}
          {!demo && (
            <button
              type="button"
              className={s.refresh}
              aria-label="Refresh"
              disabled={busy}
              onClick={onRefresh}
            >
              <RefreshCw size={16} aria-hidden="true" data-spin={busy || undefined} />
            </button>
          )}
        </p>
      </div>
      <Insights insights={report.insights} />
      <Kpis report={report} />
      <section className={s.card} aria-labelledby="traffic-trend">
        <h2 id="traffic-trend">Visitors per day</h2>
        <BarChart
          data={report.daily.map((day) => ({
            key: day.day,
            label: shortDay(day.day),
            value: day.visitors,
            detail: `${shortDay(day.day)}: ${day.visitors} visitors, ${day.views} page views, ${day.leads} enquiries`,
          }))}
          caption={`Daily unique visitors, ${shortDay(report.from)} to ${shortDay(report.to)}`}
          height={170}
        />
      </section>
      <div className={s.grid}>
        <Funnel report={report} />
        <Sources report={report} />
      </div>
      <div className={s.grid}>
        <Heatmap report={report} />
        <Audience report={report} />
      </div>
      <div className={s.grid}>
        <Sections report={report} />
        <Videos report={report} />
      </div>
      <p className={s.privacy}>
        <ShieldCheck size={16} aria-hidden="true" /> No cookies, no IP addresses, nothing stored on
        visitors&apos; devices. A visitor is an anonymous key that changes every day, and browsers
        that ask not to be tracked are not counted. Kept 13 months.
      </p>
    </>
  );
}

function Insights({ insights }: { insights: Insight[] }) {
  if (!insights.length) return null;
  return (
    <section className={s.insights} aria-label="Insights">
      {insights.map((insight) => (
        <p key={insight.text} className={s.insight} data-tone={insight.tone}>
          {insight.tone === 'up' ? (
            <TrendingUp size={18} aria-hidden="true" />
          ) : insight.tone === 'down' ? (
            <TrendingDown size={18} aria-hidden="true" />
          ) : (
            <Lightbulb size={18} aria-hidden="true" />
          )}
          <span>{insight.text}</span>
        </p>
      ))}
    </section>
  );
}

function Change({ value, label }: { value: number | null; label: string }) {
  if (value === null) return <span className={s.change}>new</span>;
  const up = value >= 0;
  return (
    <span
      className={s.change}
      data-tone={value === 0 ? undefined : up ? 'up' : 'down'}
      aria-label={`${up ? 'Up' : 'Down'} ${Math.abs(value)}% on the previous ${label}`}
    >
      {up ? (
        <ArrowUpRight size={14} aria-hidden="true" />
      ) : (
        <ArrowDownRight size={14} aria-hidden="true" />
      )}
      {Math.abs(value)}%
    </span>
  );
}

function Sparkline({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  const points = values
    .map(
      (value, i) =>
        `${values.length === 1 ? 50 : (i / (values.length - 1)) * 100},${26 - (value / max) * 24}`,
    )
    .join(' ');
  return (
    <svg className={s.spark} viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true">
      <polyline points={points} />
    </svg>
  );
}

function Kpis({ report }: { report: SiteReport }) {
  const { kpis, daily } = report;
  const period = `${report.days} days`;
  const cards = [
    {
      key: 'visitors',
      icon: Users,
      label: 'Visitors',
      value: number(kpis.visitors),
      change: kpis.change.visitors,
      spark: daily.map((day) => day.visitors),
    },
    {
      key: 'views',
      icon: Eye,
      label: 'Page views',
      value: number(kpis.views),
      change: kpis.change.views,
      spark: daily.map((day) => day.views),
    },
    {
      key: 'leads',
      icon: MessageCircle,
      label: 'Enquiries',
      value: number(kpis.leads),
      change: kpis.change.leads,
      spark: daily.map((day) => day.leads),
    },
    {
      key: 'conversion',
      icon: Percent,
      label: 'Visit to enquiry',
      value: percent(kpis.conversion),
      change: undefined,
      spark: undefined,
    },
    {
      key: 'engaged',
      icon: Timer,
      label: 'Time on site',
      value: duration(kpis.engagedSeconds),
      change: undefined,
      spark: undefined,
    },
  ];
  return (
    <section className={s.kpis} aria-label="Key numbers">
      {cards.map((card) => (
        <article key={card.key} className={s.kpi}>
          <span className={s.kpiLabel}>
            <card.icon size={16} aria-hidden="true" /> {card.label}
          </span>
          <strong>{card.value}</strong>
          {card.change !== undefined && <Change value={card.change} label={period} />}
          {card.spark && <Sparkline values={card.spark} />}
        </article>
      ))}
    </section>
  );
}

function Funnel({ report }: { report: SiteReport }) {
  return (
    <section className={s.card} aria-labelledby="traffic-funnel">
      <h2 id="traffic-funnel">From visit to enquiry</h2>
      <ol className={s.funnel}>
        {report.funnel.map((step, i) => {
          const before = report.funnel[i - 1];
          const kept = before?.visitors ? step.visitors / before.visitors : null;
          return (
            <li key={step.id}>
              <div className={s.funnelText}>
                <span>{step.label}</span>
                <b>{number(step.visitors)}</b>
              </div>
              <div className={s.bar}>
                <i style={{ width: `${Math.max(step.share * 100, step.visitors ? 2 : 0)}%` }} />
              </div>
              <small>
                {percent(step.share)} of visitors
                {kept !== null && i > 0 ? ` · ${percent(kept)} of the step before` : ''}
              </small>
            </li>
          );
        })}
      </ol>
      {report.channels.length > 0 && (
        <p className={s.note}>
          Enquiries by channel:{' '}
          {report.channels.map((channel) => `${channel.label} ${channel.visitors}`).join(' · ')}
        </p>
      )}
    </section>
  );
}

function RankTable({
  rows,
  label,
  withLeads,
}: {
  rows: Ranked[];
  label: string;
  withLeads?: boolean;
}) {
  if (!rows.length) return <p className={s.empty}>Nothing yet.</p>;
  return (
    <table className={s.table}>
      <caption className={s.srOnly}>{label}</caption>
      <thead>
        <tr>
          <th scope="col">{label}</th>
          <th scope="col">Visitors</th>
          {withLeads && <th scope="col">Enquiries</th>}
          {withLeads && <th scope="col">Rate</th>}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key}>
            <th scope="row">{row.label}</th>
            <td>{number(row.visitors)}</td>
            {withLeads && <td>{number(row.leads ?? 0)}</td>}
            {withLeads && <td>{row.visitors ? percent((row.leads ?? 0) / row.visitors) : '–'}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Sources({ report }: { report: SiteReport }) {
  return (
    <section className={s.card} aria-labelledby="traffic-sources">
      <h2 id="traffic-sources">Where visitors come from</h2>
      <RankTable rows={report.sources} label="Source" withLeads />
      {report.campaigns.length > 0 && (
        <>
          <h3>Campaigns</h3>
          <RankTable rows={report.campaigns} label="Campaign" withLeads />
        </>
      )}
      <p className={s.note}>
        Tip: add <code>?utm_source=instagram&amp;utm_campaign=december</code> to links you share to
        see each campaign here.
      </p>
    </section>
  );
}

function Heatmap({ report }: { report: SiteReport }) {
  const max = Math.max(1, ...report.heat.flat());
  const order = [1, 2, 3, 4, 5, 6, 0];
  return (
    <section className={s.card} aria-labelledby="traffic-heat">
      <h2 id="traffic-heat">When people visit (IST)</h2>
      {report.peak && (
        <p className={s.note}>
          Busiest: <b>{weekdayLabel(report.peak.weekday)}</b> around{' '}
          <b>{hourLabel(report.peak.hour)}</b>
        </p>
      )}
      <div
        className={s.heatWrap}
        role="region"
        aria-label="Visits by day and hour (scrolls sideways)"
        tabIndex={0}
      >
        <table className={s.heat}>
          <caption className={s.srOnly}>Page views by day of the week and hour, IST</caption>
          <thead>
            <tr>
              <td />
              {Array.from({ length: 24 }, (_, hour) => (
                <th key={hour} scope="col">
                  <span aria-hidden="true">{hour % 6 === 0 ? hourLabel(hour) : ''}</span>
                  <span className={s.srOnly}>{hourLabel(hour)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {order.map((weekday) => (
              <tr key={weekday}>
                <th scope="row">{weekdayLabel(weekday).slice(0, 3)}</th>
                {report.heat[weekday]!.map((count, hour) => (
                  <td
                    key={hour}
                    style={{ '--v': count / max } as React.CSSProperties}
                    title={`${weekdayLabel(weekday)} ${hourLabel(hour)}: ${count} views`}
                  >
                    <span className={s.srOnly}>{count}</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Bars({ rows, label }: { rows: Ranked[]; label: (row: Ranked) => string }) {
  const total = rows.reduce((sum, row) => sum + row.visitors, 0);
  if (!total) return <p className={s.empty}>Nothing yet.</p>;
  return (
    <ul className={s.bars}>
      {rows.map((row) => (
        <li key={row.key}>
          <span>{label(row)}</span>
          <div className={s.bar}>
            <i style={{ width: `${(row.visitors / total) * 100}%` }} />
          </div>
          <b>{percent(row.visitors / total)}</b>
        </li>
      ))}
    </ul>
  );
}

function Audience({ report }: { report: SiteReport }) {
  const devices = useMemo(
    () =>
      report.devices.map((row) => ({
        ...row,
        label: row.label.charAt(0).toUpperCase() + row.label.slice(1),
      })),
    [report.devices],
  );
  return (
    <section className={s.card} aria-labelledby="traffic-audience">
      <h2 id="traffic-audience">Audience</h2>
      <h3>Device</h3>
      <Bars rows={devices} label={(row) => row.label} />
      <h3>Country</h3>
      <Bars rows={report.countries} label={(row) => `${flag(row.key)} ${countryName(row.key)}`} />
      <h3>Time zone</h3>
      <Bars rows={report.zones} label={(row) => zoneName(row.label)} />
    </section>
  );
}

function Sections({ report }: { report: SiteReport }) {
  return (
    <section className={s.card} aria-labelledby="traffic-sections">
      <h2 id="traffic-sections">How far people scroll</h2>
      <ul className={s.bars}>
        {report.sections.map((section) => (
          <li key={section.id}>
            <span>{section.label}</span>
            <div className={s.bar}>
              <i style={{ width: `${section.share * 100}%` }} />
            </div>
            <b>{percent(section.share)}</b>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Videos({ report }: { report: SiteReport }) {
  return (
    <section className={s.card} aria-labelledby="traffic-videos">
      <h2 id="traffic-videos">Videos</h2>
      {report.videos.length ? (
        <table className={s.table}>
          <caption className={s.srOnly}>Video plays and how much was watched</caption>
          <thead>
            <tr>
              <th scope="col">Video</th>
              <th scope="col">Plays</th>
              <th scope="col">To the end</th>
              <th scope="col">Avg watched</th>
            </tr>
          </thead>
          <tbody>
            {report.videos.slice(0, 10).map((video) => (
              <tr key={video.id}>
                <th scope="row">{video.title}</th>
                <td>{number(video.plays)}</td>
                <td>{percent(video.completion)}</td>
                <td>{video.average}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className={s.empty}>No videos played yet.</p>
      )}
      {report.pages.length > 1 && (
        <p className={s.note}>
          Pages:{' '}
          {report.pages
            .map((page) => `${page.path === '/' ? 'Home' : page.path} ${number(page.views)}`)
            .join(' · ')}
        </p>
      )}
    </section>
  );
}
