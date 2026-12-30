import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { questMonthWindow } from '@/lib/quest-participation';

vi.mock('server-only', () => ({}));

type EnquiryRow = {
  id: string;
  studioId: string;
  name: string;
  phone: string;
  interest: string;
  source: string;
  stage: string;
  followUpOn: string;
  note: string;
};

const fx = vi.hoisted(() => {
  const state = {
    studioId: 'studio-landing',
    enquiries: [] as EnquiryRow[],
    rateCount: new Map<string, number>(),
    challenge: {
      id: 'cmp_referral_1',
      title: 'Take the stairs',
    },
  };
  const tx = {
    studio: {
      findFirst: async () => ({ id: state.studioId }),
    },
    showcaseEntry: {
      findMany: async () => [
        {
          id: state.challenge.id,
          kind: 'challenge',
          name: state.challenge.title,
          role: '',
          body: '',
          metric: '',
          extra: '',
          tags: '',
          instagram: '',
          month: '2026-12',
          imageId: null,
          position: 0,
          published: true,
          updatedAt: new Date('2026-12-01T00:00:00.000Z'),
        },
      ],
    },
    studioEnquiry: {
      findFirst: async ({
        where,
      }: {
        where: { studioId: string; name: string; phone: string; interest: string };
      }) =>
        state.enquiries.find(
          (row) =>
            row.studioId === where.studioId &&
            row.name === where.name &&
            row.phone === where.phone &&
            row.interest === where.interest,
        ) ?? null,
      create: async ({ data }: { data: Omit<EnquiryRow, 'id'> }) => {
        const created: EnquiryRow = { id: `enq-${state.enquiries.length + 1}`, ...data };
        state.enquiries.push(created);
        return created;
      },
    },
  };
  return { ...state, tx };
});

vi.mock('@/lib/db', () => ({
  databaseProvider: () => 'sqlite',
  db: {
    rateLimit: {
      upsert: async ({ where }: { where: { key: string } }) => {
        const next = (fx.rateCount.get(where.key) ?? 0) + 1;
        fx.rateCount.set(where.key, next);
        return { count: next };
      },
    },
    $transaction: async <T>(fn: (tx: typeof fx.tx) => Promise<T>) => fn(fx.tx),
  },
}));

import { POST } from '@/app/api/trials/route';

const ORIGIN = 'http://localhost:3000';

describe('/api/trials quest referral conversion attribution', () => {
  const fixedNow = new Date('2026-12-10T06:00:00.000Z');
  const month = questMonthWindow(fixedNow).month;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(fixedNow);
    fx.enquiries.length = 0;
    fx.rateCount.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('attributes referred quest requests to Referral and preserves staff edits on retry', async () => {
    const payload = {
      name: 'Referred Friend',
      code: '+91',
      phone: '8362941750',
      place: 'Live online',
      goal: 'Climb stairs',
      consent: true,
      quest: {
        month,
        id: fx.challenge.id,
        title: fx.challenge.title,
        source: 'Referral',
      },
    };

    const first = await POST(
      new Request(`${ORIGIN}/api/trials`, {
        method: 'POST',
        headers: {
          Origin: ORIGIN,
          'Content-Type': 'application/json',
          'x-real-ip': '2001:db8:1::1',
        },
        body: JSON.stringify(payload),
      }),
    );
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ received: true });
    expect(fx.enquiries).toHaveLength(1);
    expect(fx.enquiries[0]).toMatchObject({
      studioId: fx.studioId,
      name: 'Referred Friend',
      source: 'Referral',
      stage: 'new',
      note: 'Climb stairs',
    });

    // Simulate staff editing the enquiry, then the same visitor submitting again via Instagram.
    fx.enquiries[0].stage = 'contacted';
    fx.enquiries[0].note = 'Confirmed call tomorrow';
    const retry = await POST(
      new Request(`${ORIGIN}/api/trials`, {
        method: 'POST',
        headers: {
          Origin: ORIGIN,
          'Content-Type': 'application/json',
          'x-real-ip': '2001:db8:1::2',
        },
        body: JSON.stringify({
          ...payload,
          quest: { ...payload.quest, source: 'Instagram' },
        }),
      }),
    );
    expect(retry.status).toBe(200);
    expect(fx.enquiries).toHaveLength(1);
    expect(fx.enquiries[0]).toMatchObject({
      source: 'Referral',
      stage: 'contacted',
      note: 'Confirmed call tomorrow',
    });
  });

  it('rejects unsupported quest source values, missing consent and extra studioId', async () => {
    const base = {
      name: 'Bad Payload',
      code: '+91',
      phone: '8362941750',
      place: 'Chennai studio',
      goal: 'Help me decide',
      consent: true,
      quest: {
        month,
        id: fx.challenge.id,
        title: fx.challenge.title,
        source: 'Referral',
      },
    };
    for (const override of [
      { quest: { ...base.quest, source: 'Walk-in' } },
      { consent: false },
      { studioId: 'other-studio' },
    ]) {
      const res = await POST(
        new Request(`${ORIGIN}/api/trials`, {
          method: 'POST',
          headers: {
            Origin: ORIGIN,
            'Content-Type': 'application/json',
            'x-real-ip': '2001:db8:2::' + Math.floor(Math.random() * 900),
          },
          body: JSON.stringify({ ...base, ...override }),
        }),
      );
      expect(res.status).toBe(400);
    }
    expect(fx.enquiries).toHaveLength(0);
  });
});
