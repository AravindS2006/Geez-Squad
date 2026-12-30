import { describe, expect, it } from 'vitest';
import {
  assistantCheer,
  assistantGreeting,
  assistantMessage,
  assistantSteps,
  assistantSummary,
  assistantTip,
  BODY_STEP,
  cleanBody,
  cleanName,
  dialCodeForZone,
  formatStudioDay,
  guessTopic,
  matchQuickAnswer,
  NAME_STEP,
  normalizePhone,
  PHONE_STEP,
  QUICK_ANSWERS,
  quickAnswer,
  slotOptions,
  slotOptionsForDay,
  studioDays,
  studioOpensLabel,
} from '@/lib/assistant-flow';
import {
  kickoffDays,
  kickoffInstant,
  passCalendar,
  passCode,
  passMessage,
} from '@/lib/challenge-pass';
import { dualTime, isStudioOpen, nextStudioOpening, studioWindowInZone } from '@/lib/studio-time';
import { mailLink, whatsappLink } from '@/lib/contact';

const now = new Date('2026-11-30T04:00:00Z'); // 9:30 AM IST, Monday

describe('studio time for online clients', () => {
  it('converts studio windows to the client’s zone with a day note', () => {
    expect(studioWindowInZone(now, 'Europe/London', 17, 21, 'en-GB')).toBe('11:30 – 15:30');
    expect(studioWindowInZone(now, 'America/New_York', 6, 9, 'en-US')).toBe(
      '7:30 PM – 10:30 PM (previous day)',
    );
    expect(studioWindowInZone(now, 'Australia/Sydney', 21, 23, 'en-AU')).toMatch(/next day/);
  });
  it('shows the client’s time first and IST when it differs', () => {
    expect(dualTime('2026-11-30T12:30:00Z', 'Asia/Kolkata', 'en-US')).toEqual({
      local: '6:00 PM',
      studio: null,
    });
    expect(dualTime('2026-11-30T12:30:00Z', 'Asia/Dubai', 'en-US')).toEqual({
      local: '4:30 PM',
      studio: '6:00 PM IST',
    });
    expect(dualTime('2026-11-30T02:00:00Z', 'America/Los_Angeles', 'en-US').studio).toBe(
      'Mon 7:30 AM IST',
    );
  });
  it('uses Chennai weekend and weekday hours', () => {
    expect(isStudioOpen(now)).toBe(true);
    expect(isStudioOpen(new Date('2026-11-29T04:00:00Z'))).toBe(true);
    expect(isStudioOpen(new Date('2026-11-29T16:30:00Z'))).toBe(false);
    expect(isStudioOpen(new Date('2026-11-29T23:30:00Z'))).toBe(true);
    expect(isStudioOpen(new Date('2026-11-30T20:00:00Z'))).toBe(false);
  });
  it('finds the next opening, including Sunday', () => {
    // Saturday 11:30 PM IST → Sunday 6 AM IST.
    expect(nextStudioOpening(new Date('2026-11-28T18:00:00Z')).toISOString()).toBe(
      '2026-11-29T00:30:00.000Z',
    );
    // Wednesday 3 AM IST → the same morning.
    expect(nextStudioOpening(new Date('2026-12-01T21:30:00Z')).toISOString()).toBe(
      '2026-12-01T23:30:00.000Z',
    );
    expect(studioOpensLabel(new Date('2026-11-28T18:00:00Z'), 'Asia/Kolkata', 'en-US')).toBe(
      'tomorrow at 6:00 AM',
    );
    expect(studioOpensLabel(new Date('2026-12-01T21:30:00Z'), 'Asia/Kolkata', 'en-US')).toBe(
      'today at 5:00 AM',
    );
    expect(studioOpensLabel(new Date('2026-12-01T18:00:00Z'), 'Asia/Kolkata', 'en-US')).toBe(
      'tomorrow at 5:00 AM',
    );
  });
});

describe('assistant flow', () => {
  it('requires a name and a contact number before up to four short questions', () => {
    expect(NAME_STEP.optional).toBeFalsy();
    expect(PHONE_STEP.optional).toBeFalsy();
    expect(PHONE_STEP.kind).toBe('phone');
    for (const intent of ['demo', 'question', 'pricing', 'challenge', 'office'] as const) {
      const steps = assistantSteps(intent, 'Asia/Kolkata', now);
      expect(steps.length).toBeGreaterThanOrEqual(1);
      expect(steps.length).toBeLessThanOrEqual(4);
      expect(steps.some((step) => step.id === 'name' || step.id === 'phone')).toBe(false);
    }
  });
  it('asks for height and weight only where a coach uses them, and always optionally', () => {
    expect(BODY_STEP.optional).toBe(true);
    const has = (steps: { kind: string }[]) => steps.some((step) => step.kind === 'body');
    expect(has(assistantSteps('demo', 'Asia/Kolkata', now))).toBe(true);
    expect(has(assistantSteps('pricing', 'Asia/Kolkata', now))).toBe(true);
    expect(has(assistantSteps('challenge', 'Asia/Kolkata', now))).toBe(true);
    expect(has(assistantSteps('office', 'Asia/Kolkata', now))).toBe(false);
    expect(has(assistantSteps('question', 'Asia/Kolkata', now, 'pain'))).toBe(false);
    expect(has(assistantSteps('question', 'Asia/Kolkata', now, 'fat-loss'))).toBe(true);
  });
  it('checks and formats contact numbers', () => {
    expect(normalizePhone('+91', '98400 12345')).toBe('+91 98400 12345');
    expect(normalizePhone('+91', '098400-12345')).toBe('+91 98400 12345');
    expect(normalizePhone('+91', '919840012345')).toBe('+91 98400 12345');
    expect(normalizePhone('+91', '+971 50 123 4567')).toBe('+971 501234567');
    expect(normalizePhone('+44', '07700 900123')).toBe('+44 7700900123');
    expect(normalizePhone('+91', '12345 67890')).toBeNull();
    expect(normalizePhone('+91', '98765')).toBeNull();
    expect(normalizePhone('+91', 'call me')).toBeNull();
    expect(normalizePhone('+91', '99999 99999')).toBeNull();
    expect(normalizePhone('+91', '98765 43210')).toBeNull();
    expect(normalizePhone('+44', '1234567890')).toBeNull();
    expect(dialCodeForZone('Asia/Dubai')).toBe('+971');
    expect(dialCodeForZone('America/New_York')).toBe('+1');
    expect(dialCodeForZone('Asia/Kolkata')).toBe('+91');
  });
  it('accepts blank or plausible height and weight', () => {
    expect(cleanBody('', '')).toEqual({ heightCm: null, weightKg: null, error: null });
    expect(cleanBody('172', '68.5')).toEqual({ heightCm: 172, weightKg: 68.5, error: null });
    expect(cleanBody('17', '').error).toMatch(/Height/);
    expect(cleanBody('', '900').error).toMatch(/Weight/);
  });
  it('summarises the answers and adds a call-back request to the message', () => {
    const answers = {
      intent: 'demo' as const,
      name: 'Asha',
      phone: '+91 98765 43210',
      goal: 'fat-loss',
      heightCm: '160',
      weightKg: '62',
      callback: 'yes',
    };
    const rows = assistantSummary(answers, 'Asia/Kolkata', now);
    expect(rows.map((row) => row.label)).toEqual(['Name', 'Phone', 'Goal', 'Height', 'Weight']);
    const message = assistantMessage(answers, 'Asia/Kolkata', now);
    expect(message).toContain('📱 Phone: +91 98765 43210');
    expect(message).toContain('📏 Height: 160 cm');
    expect(message).toContain('Please call me back on: +91 98765 43210.');
    expect(
      assistantMessage({ ...answers, callback: undefined }, 'Asia/Kolkata', now),
    ).not.toContain('call me back');
  });
  it('greets with what the opening button already chose', () => {
    expect(assistantGreeting('Asha', 8, { intent: 'demo', coach: 'Jeeva Sundaramoorthy' })).toBe(
      'Good morning, Asha! Great to meet you. Let’s set up your free trial with Jeeva.',
    );
    expect(assistantGreeting(null, 19, { intent: 'demo', program: 'Yoga & mobility' })).toBe(
      'Good evening! Let’s set up your free Yoga & mobility trial.',
    );
    expect(assistantGreeting('Asha', 14, { intent: 'pricing', plan: 'Hybrid training' })).toMatch(
      /quote for Hybrid training\.$/,
    );
    expect(assistantGreeting('Asha', 14)).toMatch(/What can the Squad do for you today\?$/);
  });
  it('greets by name and time of day, and cleans what was typed', () => {
    expect(cleanName('  Aravind   S ')).toBe('Aravind S');
    expect(cleanName('   ')).toBeNull();
    expect(assistantGreeting('Asha', 8)).toMatch(/^Good morning, Asha!/);
    expect(assistantGreeting(null, 19)).toMatch(/^Good evening!/);
    expect(assistantCheer(2, 'Asha')).toContain('Asha');
    expect(assistantCheer(1, 'Asha')).not.toContain('Asha');
  });
  it('routes a typed question to the closest topic', () => {
    expect(guessTopic('My knee hurts when I squat')).toBe('pain');
    expect(guessTopic('What should I eat after training?')).toBe('nutrition');
    expect(guessTopic('How do I lose belly fat')).toBe('fat-loss');
    expect(guessTopic('My hips feel stiff')).toBe('mobility');
    expect(guessTopic('hello')).toBe('strength');
  });
  it('labels time slots in the visitor’s own time when abroad', () => {
    expect(slotOptions('Asia/Kolkata', now)[0].hint).toBe('6 AM – 9 AM');
    // 17:00–21:00 IST is 15:30–19:30 in Dubai, displayed in the visitor's locale.
    const clock = new Intl.DateTimeFormat(undefined, {
      timeZone: 'UTC',
      hour: 'numeric',
      minute: '2-digit',
    });
    const start = clock.format(Date.UTC(2026, 10, 30, 15, 30));
    const end = clock.format(Date.UTC(2026, 10, 30, 19, 30));
    expect(slotOptions('Asia/Dubai', now)[3].hint).toBe(`${start} – ${end} your time`);
  });
  it('builds a WhatsApp message with the answers and the client’s time zone', () => {
    const message = assistantMessage(
      {
        intent: 'demo',
        place: 'online',
        goal: 'mobility',
        slot: 'evening',
        name: 'Sam',
        program: 'Yoga & mobility',
      },
      'Europe/London',
      now,
    );
    expect(message).toContain('FREE TRIAL SESSION');
    expect(message).toContain('👤 Name: Sam');
    expect(message).toContain('• Program: Yoga & mobility');
    expect(message).toContain('🌐 Training Mode: Online (Train from anywhere)');
    expect(message).toContain('Evening (5:00 PM – 9:00 PM IST)');
    expect(message).toContain('London time');
    expect(assistantMessage({ intent: 'office' }, 'Asia/Kolkata', now)).not.toContain('Based in');
  });
  it('offers a safe tip for questions and sends pain to a professional first', () => {
    expect(assistantTip({ intent: 'question', topic: 'pain' })?.text).toMatch(/doctor/);
    expect(assistantTip({ intent: 'demo' })).toBeNull();
  });
  it('links to the studio’s WhatsApp and email only', () => {
    expect(whatsappLink('Hi there')).toBe('https://wa.me/919600064354?text=Hi%20there');
    expect(mailLink('Hello studio')).toBe('mailto:info@geezsquad.com?subject=Hello%20studio');
  });
});

describe('assistant: day and time', () => {
  it('offers today while a slot is bookable, then the next open days without Sunday', () => {
    // Monday 9:30 AM IST.
    const days = studioDays(now);
    expect(days.map((day) => day.id)).toEqual([
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
    ]);
    expect(days[0]).toMatchObject({ label: 'Today', hint: '30 Nov' });
    expect(days[1]).toMatchObject({ label: 'Tomorrow', hint: '1 Dec' });
    expect(days[2]).toMatchObject({ label: 'Wed', hint: '2 Dec' });
    // Saturday 10:30 PM IST: nothing left today, Sunday is closed, so Monday leads.
    const late = studioDays(new Date('2026-11-28T17:00:00Z'));
    expect(late[0]).toMatchObject({ id: '2026-11-30', label: 'Mon' });
  });
  it('only offers slots with an hour left on the same day', () => {
    const at4pm = new Date('2026-11-30T10:30:00Z'); // Monday 4 PM IST
    expect(slotOptionsForDay('2026-11-30', 'Asia/Kolkata', at4pm).map((slot) => slot.id)).toEqual([
      'evening',
      'night',
    ]);
    expect(slotOptionsForDay('2026-12-01', 'Asia/Kolkata', at4pm)).toHaveLength(5);
  });
  it('puts the chosen day in the summary and the message', () => {
    expect(formatStudioDay('2026-12-02')).toBe('Wed 2 Dec');
    const answers = { intent: 'demo' as const, day: '2026-12-02', slot: 'evening', name: 'Asha' };
    const rows = assistantSummary(answers, 'Asia/Kolkata', now);
    expect(rows.map((row) => row.label)).toEqual(['Name', 'Preferred day', 'Preferred time']);
    expect(assistantMessage(answers, 'Asia/Kolkata', now)).toContain(
      '📅 Preferred Day: Wednesday, 2 December',
    );
  });
  it('asks for the day on the same step as the time, so requests stay short', () => {
    const slot = assistantSteps('demo', 'Asia/Kolkata', now).find((step) => step.id === 'slot');
    expect(slot?.days?.length).toBe(6);
    expect(assistantSteps('demo', 'Asia/Kolkata', now)).toHaveLength(4);
  });
});

describe('assistant: quick answers', () => {
  it('matches common questions and leaves coaching questions to a coach', () => {
    expect(matchQuickAnswer('What are your timings?')).toBe('hours');
    expect(matchQuickAnswer('are you open on sunday')).toBe('hours');
    expect(matchQuickAnswer('Where is the studio located?')).toBe('location');
    expect(matchQuickAnswer('How much is the monthly fee')).toBe('pricing');
    expect(matchQuickAnswer('Is the free trial really free?')).toBe('trial');
    expect(matchQuickAnswer('Can I train online from Dubai?')).toBe('online');
    expect(matchQuickAnswer('Do you have kickboxing classes')).toBe('programs');
    expect(matchQuickAnswer('What should I wear?')).toBe('bring');
    for (const question of [
      'My knee hurts when I squat',
      'What should I eat after training?',
      'How do I lose belly fat',
      'My hips feel stiff',
      'hello',
    ])
      expect(matchQuickAnswer(question)).toBeNull();
  });
  it('answers from the studio’s own details, in the visitor’s time when abroad', () => {
    const open = quickAnswer('hours', 'Asia/Kolkata', now, 'en-US');
    expect(open.text).toContain('Mon–Fri 5 AM – 11 PM IST · Sat–Sun 6 AM – 10 PM IST');
    expect(open.text).toContain('We’re open right now.');
    const dubaiNight = quickAnswer(
      'hours',
      'Asia/Dubai',
      new Date('2026-11-28T18:00:00Z'),
      'en-US',
    );
    expect(dubaiNight.text).toContain('4:30 AM – 8:30 PM in Dubai');
    expect(dubaiNight.text).toContain('open again tomorrow at 4:30 AM your time');
    expect(quickAnswer('location', 'Asia/Kolkata', now).action).toMatchObject({
      kind: 'link',
      href: expect.stringMatching(/^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=Geez/),
    });
    const pricing = quickAnswer('pricing', 'Asia/Kolkata', now);
    expect(pricing.text).toContain('Online coaching, Hybrid training (most popular) and 1-on-1');
    expect(pricing.action).toMatchObject({ kind: 'intent', intent: 'pricing' });
    const online = quickAnswer('online', 'Asia/Kolkata', now);
    expect(online.text).toContain('Dubai, London, New York, San Francisco and Sydney');
    expect(online.text).toContain('WhatsApp support');
    expect(online.action).toMatchObject({ intent: 'demo', answers: { place: 'online' } });
  });
  it('gives every chip an answer and a question to show', () => {
    for (const item of QUICK_ANSWERS) {
      expect(item.question.endsWith('?')).toBe(true);
      expect(quickAnswer(item.id, 'Europe/London', now).text.length).toBeGreaterThan(40);
    }
  });
});

describe('challenge pass', () => {
  it('offers the next studio days (no Sundays) from tomorrow', () => {
    const days = kickoffDays(new Date('2026-11-28T04:00:00Z'), 3); // Saturday in IST
    expect(days).toEqual(['2026-11-30', '2026-12-01', '2026-12-02']);
  });
  it('builds a confirmation message and a tentative calendar event in IST', () => {
    const pass = {
      challenge: 'Festive Fit',
      level: 'beginner' as const,
      mode: 'studio' as const,
      day: '2026-12-01',
      slot: 'evening' as const,
      name: 'Asha',
      code: 'ABCDE',
    };
    expect(kickoffInstant('2026-12-01', 'evening').toISOString()).toBe('2026-12-01T12:30:00.000Z');
    const message = passMessage(pass, 'Asia/Kolkata', now);
    expect(message).toContain('Festive Fit');
    expect(message).toContain('• Pass: ABCDE');
    const ics = passCalendar(pass, 'Geez Squad, Saligramam, Chennai', now);
    expect(ics).toContain('DTSTART:20261201T123000Z');
    expect(ics).toContain('STATUS:TENTATIVE');
    expect(ics).toContain('LOCATION:Geez Squad\\, Saligramam\\, Chennai');
    expect(passCode(() => 0)).toBe('AAAAA');
  });
});

it('formats the full IST trial enquiry with visitor details', () => {
  expect(
    assistantMessage(
      {
        intent: 'demo',
        name: 'Asha',
        phone: '+91 98765 43210',
        callback: 'yes',
        place: 'online',
        goal: 'fat-loss',
        heightCm: '170',
        weightKg: '70',
        day: '2026-12-12',
        slot: 'early',
      },
      'Asia/Kolkata',
      now,
    ),
  ).toBe(`💪 Hi Geez Squad!

👋 I would like to book a FREE TRIAL SESSION!

📋 My Details

👤 Name: Asha
📱 Phone: +91 98765 43210
🌐 Training Mode: Online (Train from anywhere)
🎯 Fitness Goal: Lose Fat
📏 Height: 170 cm
⚖️ Weight: 70 kg

📅 Preferred Day: Saturday, 12 December
⏰ Preferred Time: Early Morning (6:00 AM – 9:00 AM IST)

📞 Please call me back on: +91 98765 43210.

🔥 Looking forward to starting my fitness journey with Geez Squad!

Small Steps. Stronger Tomorrows. 🚀`);
});
