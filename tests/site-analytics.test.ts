import { describe, expect, it } from 'vitest';
import {
  buildSiteReport,
  isBot,
  optedOut,
  percentChange,
  rangeDays,
  referrerLabel,
  sampleSiteRaw,
  siteBatchSchema,
  sourceLabel,
  studioClock,
  type SiteRaw,
} from '@/lib/site-analytics';
import { dailyVisitorKey } from '@/lib/site-visitor';
import { registerSiteTracker, trackSite, type TrackedEvent } from '@/lib/site-track';
import { leadFromHref } from '@/components/site-tracker';

const now = new Date('2026-12-01T06:30:00Z'); // Tuesday 12:00 IST

describe('site traffic: collection', () => {
  const batch = {
    path: '/',
    referrer: 'https://l.instagram.com/',
    utm: { source: 'instagram', campaign: 'december' },
    zone: 'Asia/Dubai',
    device: 'phone',
    events: [
      { kind: 'view' },
      { kind: 'section', name: 'stories' },
      { kind: 'video', name: 'story-akshaya', value: 92 },
    ],
  };
  it('accepts a public-page batch and fills defaults', () => {
    const parsed = siteBatchSchema.parse(batch);
    expect(parsed.events[0]).toEqual({ kind: 'view', name: '', value: 0 });
    expect(parsed.utm.campaign).toBe('december');
  });
  it('rejects other pages, unknown kinds, oversized batches and extra fields', () => {
    expect(() => siteBatchSchema.parse({ ...batch, path: '/app' })).toThrow();
    expect(() => siteBatchSchema.parse({ ...batch, events: [{ kind: 'login' }] })).toThrow();
    expect(() =>
      siteBatchSchema.parse({
        ...batch,
        events: Array.from({ length: 41 }, () => ({ kind: 'ping' })),
      }),
    ).toThrow();
    expect(() => siteBatchSchema.parse({ ...batch, email: 'a@example.test' })).toThrow();
    expect(() => siteBatchSchema.parse({ ...batch, zone: '../etc' })).toThrow();
    expect(() =>
      siteBatchSchema.parse({ ...batch, events: [{ kind: 'section', name: '<script>' }] }),
    ).toThrow();
  });
  it('strips anything but words from campaign labels', () => {
    expect(
      siteBatchSchema.parse({ ...batch, utm: { campaign: 'dec<b>sale</b>' } }).utm.campaign,
    ).toBe('decbsaleb');
  });
  it('drops bots, headless browsers and visitors who opt out', () => {
    expect(isBot('Mozilla/5.0 (compatible; Googlebot/2.1)')).toBe(true);
    expect(isBot('Mozilla/5.0 HeadlessChrome/131.0')).toBe(true);
    expect(isBot('WhatsApp/2.23')).toBe(true);
    expect(isBot('')).toBe(true);
    expect(isBot('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1')).toBe(
      false,
    );
    expect(optedOut(new Headers({ dnt: '1' }))).toBe(true);
    expect(optedOut(new Headers({ 'sec-gpc': '1' }))).toBe(true);
    expect(optedOut(new Headers())).toBe(false);
  });
  it('names where a visit came from', () => {
    expect(referrerLabel('https://l.instagram.com/?u=x', 'geezsquad.com')).toBe('Instagram');
    expect(referrerLabel('https://www.google.co.in/', 'geezsquad.com')).toBe('Google');
    expect(referrerLabel('https://wa.me/', 'geezsquad.com')).toBe('WhatsApp');
    expect(referrerLabel('https://www.example.org/blog', 'geezsquad.com')).toBe('example.org');
    expect(referrerLabel('https://geezsquad.com/coaches', 'geezsquad.com')).toBe('');
    expect(referrerLabel('', 'geezsquad.com')).toBe('');
    expect(sourceLabel({ source: 'instagram', referrer: 'Google' })).toBe('Instagram');
    expect(sourceLabel({ source: 'newsletter', referrer: '' })).toBe('newsletter');
    expect(sourceLabel({ source: '', referrer: '' })).toBe('Direct');
  });
  it('uses studio time for days, hours and weekdays', () => {
    expect(studioClock(new Date('2026-12-01T20:00:00Z'))).toEqual({
      day: '2026-12-02',
      hour: 1,
      weekday: 3,
    });
    expect(rangeDays(now, 7)).toEqual({
      from: '2026-11-25',
      to: '2026-12-01',
      previousFrom: '2026-11-18',
      previousTo: '2026-11-24',
    });
  });
  it('keys a visitor anonymously, per day and per studio', () => {
    const key = dailyVisitorKey('secret', '2026-12-01', 'studio', '203.0.113.7', 'Safari');
    expect(key).toHaveLength(22);
    expect(key).not.toContain('203');
    expect(dailyVisitorKey('secret', '2026-12-01', 'studio', '203.0.113.7', 'Safari')).toBe(key);
    expect(dailyVisitorKey('secret', '2026-12-02', 'studio', '203.0.113.7', 'Safari')).not.toBe(
      key,
    );
    expect(dailyVisitorKey('secret', '2026-12-01', 'other', '203.0.113.7', 'Safari')).not.toBe(key);
    expect(dailyVisitorKey('secret', '2026-12-01', 'studio', '203.0.113.7', 'Chrome')).not.toBe(
      key,
    );
  });
  it('turns enquiry links into lead channels', () => {
    expect(leadFromHref('https://wa.me/919600064354?text=Hi')).toBe('whatsapp');
    expect(leadFromHref('tel:+919600064354')).toBe('call');
    expect(leadFromHref('mailto:info@geezsquad.com')).toBe('email');
    expect(leadFromHref('https://www.instagram.com/geezsquad2.0/')).toBeNull();
  });
  it('records page events only while a tracker is mounted', () => {
    const seen: TrackedEvent[] = [];
    trackSite('assistant', 'open');
    const stop = registerSiteTracker((event) => seen.push(event));
    trackSite('assistant', 'Intent:Demo Trial', 3.6);
    trackSite('video', 'story-akshaya', 250_000);
    stop();
    trackSite('lead', 'whatsapp');
    expect(seen).toEqual([
      { kind: 'assistant', name: 'intent:demo-trial', value: 4 },
      { kind: 'video', name: 'story-akshaya', value: 86_400 },
    ]);
  });
});

describe('site traffic: report', () => {
  const raw: SiteRaw = {
    days: 7,
    from: '2026-11-25',
    to: '2026-12-01',
    visitorDays: [
      { day: '2026-11-30', visitor: 'a', views: 2 },
      { day: '2026-11-30', visitor: 'b', views: 1 },
      { day: '2026-12-01', visitor: 'c', views: 1 },
      { day: '2026-12-01', visitor: 'd', views: 3 },
    ],
    previous: { visitors: 2, views: 4, leads: 0 },
    live: 2,
    steps: [
      ...['stars', 'about', 'method', 'plans'].map((name) => ({
        kind: 'section',
        name,
        visitor: 'a',
      })),
      ...['stars', 'about', 'method'].map((name) => ({ kind: 'section', name, visitor: 'd' })),
      { kind: 'section', name: 'stars', visitor: 'b' },
      { kind: 'assistant', name: 'open', visitor: 'a' },
      { kind: 'assistant', name: 'open', visitor: 'd' },
      { kind: 'assistant', name: 'intent:demo', visitor: 'a' },
      { kind: 'lead', name: 'whatsapp', visitor: 'a' },
    ],
    audience: [
      {
        visitor: 'a',
        referrer: '',
        source: 'instagram',
        campaign: 'december',
        device: 'phone',
        country: 'IN',
        zone: 'Asia/Kolkata',
      },
      {
        visitor: 'b',
        referrer: 'Google',
        source: '',
        campaign: '',
        device: 'desktop',
        country: 'AE',
        zone: 'Asia/Dubai',
      },
      {
        visitor: 'c',
        referrer: '',
        source: '',
        campaign: '',
        device: 'phone',
        country: 'IN',
        zone: 'Asia/Kolkata',
      },
      {
        visitor: 'd',
        referrer: 'Instagram',
        source: '',
        campaign: '',
        device: 'phone',
        country: '',
        zone: '',
      },
    ],
    heat: [
      { weekday: 6, hour: 19, count: 5 },
      { weekday: 1, hour: 7, count: 2 },
    ],
    videos: [
      { name: 'story-akshaya', plays: 4, completed: 3, avgPercent: 81.4 },
      { name: 'star-deepa-balu', plays: 6, completed: 1, avgPercent: 40 },
    ],
    engagedSeconds: { average: 95.6, samples: 3 },
    pages: [
      { path: '/coaches', views: 1 },
      { path: '/', views: 6 },
    ],
  };
  const report = buildSiteReport(raw);
  it('counts visitors, views, enquiries and the change on the period before', () => {
    expect(report.kpis).toMatchObject({
      visitors: 4,
      views: 7,
      leads: 1,
      live: 2,
      engagedSeconds: 96,
    });
    expect(report.kpis.conversion).toBe(0.25);
    expect(report.kpis.change).toEqual({ visitors: 100, views: 75, leads: null });
    expect(report.daily).toHaveLength(7);
    expect(report.daily.at(-2)).toEqual({ day: '2026-11-30', visitors: 2, views: 3, leads: 1 });
  });
  it('follows visitors from visit to enquiry', () => {
    expect(report.funnel.map((step) => [step.id, step.visitors])).toEqual([
      ['visited', 4],
      ['explored', 2],
      ['assistant', 2],
      ['request', 1],
      ['contacted', 1],
    ]);
    expect(report.channels).toEqual([{ key: 'whatsapp', label: 'WhatsApp', visitors: 1 }]);
  });
  it('ranks sources with their enquiries, and the audience', () => {
    expect(report.sources[0]).toEqual({
      key: 'Instagram',
      label: 'Instagram',
      visitors: 2,
      leads: 1,
    });
    expect(report.sources.map((row) => row.key).sort()).toEqual(['Direct', 'Google', 'Instagram']);
    expect(report.campaigns).toEqual([
      { key: 'december', label: 'december', visitors: 1, leads: 1 },
    ]);
    expect(report.devices[0]).toMatchObject({ key: 'phone', visitors: 3 });
    expect(report.countries.map((row) => row.key)).toContain('Unknown');
  });
  it('shows how far people scroll, video completion, pages and the peak hour', () => {
    expect(report.sections[0]).toMatchObject({ id: 'stars', visitors: 3, share: 0.75 });
    expect(report.sections.find((s) => s.id === 'plans')?.visitors).toBe(1);
    expect(report.videos[0]).toMatchObject({
      id: 'star-deepa-balu',
      title: 'Deepa Balu',
      plays: 6,
    });
    expect(report.videos[1]).toMatchObject({ id: 'story-akshaya', completion: 0.75, average: 81 });
    expect(report.pages[0]).toEqual({ path: '/', views: 6 });
    expect(report.peak).toEqual({ weekday: 6, hour: 19 });
    expect(report.heat[6]![19]).toBe(5);
  });
  it('writes insights only where the numbers support them', () => {
    const texts = report.insights.map((insight) => insight.text);
    expect(texts[0]).toBe(
      'Visitors are up 100% on the previous 7 days, with Instagram the biggest source.',
    );
    expect(texts.some((text) => text.includes('most watched'))).toBe(true);
    // Too few visitors for peak-time or abroad claims.
    expect(texts.some((text) => text.includes('good time to post'))).toBe(false);
    const empty = buildSiteReport({ ...raw, visitorDays: [], steps: [], audience: [], videos: [] });
    expect(empty.insights).toHaveLength(1);
    expect(empty.insights[0]!.text).toMatch(/No visits recorded yet/);
    expect(percentChange(5, 0)).toBeNull();
    expect(percentChange(5, 10)).toBe(-50);
  });
  it('builds a believable demo report', () => {
    const sample = buildSiteReport(sampleSiteRaw(now, 30));
    expect(sample.kpis.visitors).toBeGreaterThan(500);
    expect(sample.kpis.leads).toBeGreaterThan(0);
    expect(sample.daily).toHaveLength(30);
    expect(sample.insights.length).toBeGreaterThan(2);
    expect(buildSiteReport(sampleSiteRaw(now, 30)).kpis).toEqual(sample.kpis);
  });
});
