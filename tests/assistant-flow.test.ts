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
  guessTopic,
  NAME_STEP,
  normalizePhone,
  PHONE_STEP,
  slotOptions,
} from '@/lib/assistant-flow';
import {
  kickoffDays,
  kickoffInstant,
  passCalendar,
  passCode,
  passMessage,
} from '@/lib/challenge-pass';
import { dualTime, isStudioOpen, studioWindowInZone } from '@/lib/studio-time';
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
  it('knows the studio is closed on Sundays and at night', () => {
    expect(isStudioOpen(now, 6, 23)).toBe(true);
    expect(isStudioOpen(new Date('2026-11-29T04:00:00Z'), 6, 23)).toBe(false);
    expect(isStudioOpen(new Date('2026-11-30T20:00:00Z'), 6, 23)).toBe(false);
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
    expect(normalizePhone('+91', '98765 43210')).toBe('+91 98765 43210');
    expect(normalizePhone('+91', '098765-43210')).toBe('+91 98765 43210');
    expect(normalizePhone('+91', '919876543210')).toBe('+91 98765 43210');
    expect(normalizePhone('+91', '+971 50 123 4567')).toBe('+971 501234567');
    expect(normalizePhone('+44', '07700 900123')).toBe('+44 7700900123');
    expect(normalizePhone('+91', '12345 67890')).toBeNull();
    expect(normalizePhone('+91', '98765')).toBeNull();
    expect(normalizePhone('+91', 'call me')).toBeNull();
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
    expect(message).toContain('• Phone: +91 98765 43210');
    expect(message).toContain('• Height: 160 cm');
    expect(message).toContain('Please call me back on +91 98765 43210.');
    expect(
      assistantMessage({ ...answers, callback: undefined }, 'Asia/Kolkata', now),
    ).not.toContain('call me back');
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
    expect(slotOptions('Asia/Dubai', now)[3].hint).toBe('3:30 PM – 7:30 PM your time');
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
    expect(message).toContain('free trial session');
    expect(message).toContain('• Name: Sam');
    expect(message).toContain('• Program: Yoga & mobility');
    expect(message).toContain('• Train: Online, from anywhere');
    expect(message).toContain('Evening, 5 PM – 9 PM IST');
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
