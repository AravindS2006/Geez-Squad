/**
 * The Geez Squad assistant: a short guided conversation that ends in a ready-to-send WhatsApp
 * message to the studio office, with call and email as alternatives. It always asks for a
 * name and a contact number first, then three or four taps, plus an optional height and
 * weight step where a coach would use them.
 * Pure: the component renders these steps and the message, so both can be unit tested.
 */
import { studioContact } from './contact';
import { isStudioZone, studioWindowInZone, zoneCity } from './studio-time';

export type AssistantIntent = 'demo' | 'question' | 'pricing' | 'challenge' | 'office';

export type AssistantAnswers = {
  intent?: AssistantIntent;
  place?: string;
  goal?: string;
  slot?: string;
  topic?: string;
  reason?: string;
  level?: string;
  question?: string;
  name?: string;
  /** Contact number with country code, e.g. "+91 98765 43210". */
  phone?: string;
  /** Optional body details (strings as typed, validated by `cleanBody`). */
  heightCm?: string;
  weightKg?: string;
  /** "yes" when the visitor asks the office to call them back. */
  callback?: string;
  /** Pre-selected by the button that opened the assistant. */
  program?: string;
  plan?: string;
  challenge?: string;
  coach?: string;
};

export type AssistantOption = { id: string; label: string; emoji: string; hint?: string };
export type AssistantStep = {
  id: Exclude<keyof AssistantAnswers, 'intent' | 'program' | 'plan' | 'challenge' | 'coach'>;
  prompt: string;
  /** `body` collects height and weight together (stored as heightCm and weightKg). */
  kind: 'choice' | 'text' | 'phone' | 'body';
  options?: AssistantOption[];
  placeholder?: string;
  optional?: boolean;
};

export const INTENTS: (AssistantOption & { id: AssistantIntent })[] = [
  { id: 'demo', label: 'Book a free trial session', emoji: '🗓️', hint: 'Studio or online' },
  { id: 'question', label: 'Ask a workout or diet question', emoji: '💬', hint: 'A coach replies' },
  { id: 'pricing', label: 'Plans & pricing', emoji: '💳', hint: 'Get a quote' },
  { id: 'challenge', label: 'Join this month’s challenge', emoji: '🏆', hint: 'Free kickoff' },
  { id: 'office', label: 'Talk to the studio office', emoji: '☎️', hint: 'Schedules & bookings' },
];

const PLACES: AssistantOption[] = [
  { id: 'studio', label: 'At the studio in Saligramam', emoji: '🏋️' },
  { id: 'online', label: 'Online, from anywhere', emoji: '🌍' },
  { id: 'hybrid', label: 'Both (hybrid)', emoji: '🔁' },
];

const GOALS: AssistantOption[] = [
  { id: 'fat-loss', label: 'Lose fat', emoji: '🔥' },
  { id: 'strength', label: 'Build strength & muscle', emoji: '💪' },
  { id: 'mobility', label: 'Move better, without pain', emoji: '🧘' },
  { id: 'transformation', label: 'A full body transformation', emoji: '⭐' },
  { id: 'performance', label: 'Sport performance', emoji: '⚡' },
];

/** Studio-time windows (IST, 24 h). */
export const SLOTS: (AssistantOption & { from: number; to: number })[] = [
  { id: 'early', label: 'Early morning', emoji: '🌅', from: 6, to: 9 },
  { id: 'morning', label: 'Late morning', emoji: '☀️', from: 9, to: 12 },
  { id: 'afternoon', label: 'Afternoon', emoji: '🌤️', from: 12, to: 17 },
  { id: 'evening', label: 'Evening', emoji: '🌇', from: 17, to: 21 },
  { id: 'night', label: 'Night', emoji: '🌙', from: 21, to: 23 },
];

const TOPICS: AssistantOption[] = [
  { id: 'mobility', label: 'Stiffness & mobility', emoji: '🧘' },
  { id: 'strength', label: 'Strength training', emoji: '🏋️' },
  { id: 'fat-loss', label: 'Fat loss', emoji: '🔥' },
  { id: 'nutrition', label: 'Food & diet', emoji: '🥗' },
  { id: 'pain', label: 'An injury or pain', emoji: '🩹' },
];

const REASONS: AssistantOption[] = [
  { id: 'schedule', label: 'Schedule or reschedule a session', emoji: '📅' },
  { id: 'membership', label: 'Membership & payments', emoji: '💳' },
  { id: 'private', label: 'A private or celebrity booking', emoji: '🎬' },
  { id: 'other', label: 'Something else', emoji: '✉️' },
];

const LEVELS: AssistantOption[] = [
  { id: 'beginner', label: 'Just starting out', emoji: '🌱' },
  { id: 'intermediate', label: 'I train now and then', emoji: '🔁' },
  { id: 'advanced', label: 'I train most weeks', emoji: '🚀' },
];

/**
 * Asked first, before the visitor picks what they need, so every later message can use it.
 * Optional: Skip keeps the conversation going without a name.
 */
export const NAME_STEP: AssistantStep = {
  id: 'name',
  prompt: 'Hi! I’m Geez, the Squad’s assistant. What should I call you?',
  kind: 'text',
  placeholder: 'Your first name',
};

/** Asked right after the name; required so the office can always reach the visitor. */
export const PHONE_STEP: AssistantStep = {
  id: 'phone',
  prompt: 'What’s the best number to reach you? We reply on WhatsApp.',
  kind: 'phone',
  placeholder: '98765 43210',
};

/** Optional, and only where a coach would use it (trial, pricing, challenge, body questions). */
export const BODY_STEP: AssistantStep = {
  id: 'weightKg',
  prompt: 'Optional: your height and weight help the coach plan your first session.',
  kind: 'body',
  optional: true,
};

export const DIAL_CODES = [
  { code: '+91', label: '🇮🇳 +91' },
  { code: '+971', label: '🇦🇪 +971' },
  { code: '+44', label: '🇬🇧 +44' },
  { code: '+1', label: '🇺🇸 +1' },
  { code: '+61', label: '🇦🇺 +61' },
  { code: '+65', label: '🇸🇬 +65' },
  { code: '+974', label: '🇶🇦 +974' },
  { code: '+966', label: '🇸🇦 +966' },
  { code: '+60', label: '🇲🇾 +60' },
] as const;

/** The likely country code for the visitor's time zone (India when unsure). */
export function dialCodeForZone(zone: string): string {
  if (zone === 'Asia/Dubai' || zone === 'Asia/Muscat') return '+971';
  if (zone === 'Europe/London') return '+44';
  if (zone.startsWith('America/')) return '+1';
  if (zone.startsWith('Australia/')) return '+61';
  if (zone === 'Asia/Singapore') return '+65';
  if (zone === 'Asia/Qatar') return '+974';
  if (zone === 'Asia/Riyadh') return '+966';
  if (zone === 'Asia/Kuala_Lumpur') return '+60';
  return '+91';
}

/**
 * A contact number from a country code and what the visitor typed, formatted for the message,
 * or null when it is not a plausible number. A number typed with its own "+" code wins over the
 * selected code. Indian mobiles must be 10 digits starting 6–9.
 */
export function normalizePhone(dial: string, typed: string): string | null {
  const raw = typed.trim();
  if (!/^[+\d\s().-]{6,24}$/.test(raw)) return null;
  let code = dial.replace(/[^\d]/g, '');
  let digits = raw.replace(/\D/g, '');
  if (raw.startsWith('+')) {
    const known = DIAL_CODES.map((item) => item.code.slice(1)).find((c) => digits.startsWith(c));
    if (!known) return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
    code = known;
    digits = digits.slice(known.length);
  } else if (code === '91' && digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  }
  digits = digits.replace(/^0+/, '');
  if (code === '91') {
    if (!/^[6-9]\d{9}$/.test(digits)) return null;
    return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  }
  if (digits.length < 6 || digits.length > 12) return null;
  return `+${code} ${digits}`;
}

/** Height (cm) and weight (kg) as typed; each optional, each checked against adult ranges. */
export function cleanBody(height: string, weight: string) {
  const parse = (value: string) => {
    const text = value.trim();
    if (!text) return null;
    const number = Number(text.replace(',', '.'));
    return Number.isFinite(number) ? Math.round(number * 10) / 10 : NaN;
  };
  const heightCm = parse(height);
  const weightKg = parse(weight);
  const errors: string[] = [];
  if (heightCm !== null && !(heightCm >= 100 && heightCm <= 230))
    errors.push('Height should be between 100 and 230 cm.');
  if (weightKg !== null && !(weightKg >= 25 && weightKg <= 250))
    errors.push('Weight should be between 25 and 250 kg.');
  return { heightCm, weightKg, error: errors.join(' ') || null };
}

/** A first name the visitor typed, trimmed to one short word or two, or null. */
export function cleanName(value: string | undefined | null): string | null {
  const name = (value ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
  return name ? name : null;
}

/** The greeting after the name step, with the time of day in the visitor's zone. */
export function assistantGreeting(name: string | null, hour: number): string {
  const part =
    hour < 5
      ? 'Up late'
      : hour < 12
        ? 'Good morning'
        : hour < 17
          ? 'Good afternoon'
          : 'Good evening';
  return name
    ? `${part}, ${name}! Great to meet you. What can the Squad do for you today?`
    : `${part}! What can the Squad do for you today?`;
}

/** Light encouragement after an answer, so the chat feels like a coach and not a form. */
export function assistantCheer(stepIndex: number, name: string | null): string {
  const cheers = ['Love it.', 'Nice choice.', 'Got it.', 'Perfect.'];
  const cheer = cheers[stepIndex % cheers.length];
  return name && stepIndex % 2 === 0 ? `${cheer.slice(0, -1)}, ${name}.` : cheer;
}

const TOPIC_WORDS: [string, RegExp][] = [
  ['pain', /\b(pain|hurt|injur|ache|sore|knee|back|shoulder|sprain|physio)/i],
  ['nutrition', /\b(diet|food|eat|meal|protein|calorie|nutrition|veg|carb|sugar|weight gain)/i],
  ['fat-loss', /\b(fat|lose|loss|slim|belly|weight|kg|tummy)/i],
  ['mobility', /\b(stiff|mobility|flexib|stretch|tight|yoga|posture)/i],
  ['strength', /\b(strength|muscle|strong|gym|lift|bulk|abs|tone|bench|squat|deadlift)/i],
];

/** The question topic a free-typed message is most likely about (strength when unsure). */
export function guessTopic(text: string): string {
  return TOPIC_WORDS.find(([, words]) => words.test(text))?.[0] ?? 'strength';
}

/** Slot options with the window shown in the visitor's own time when they are abroad. */
export function slotOptions(zone: string, now: Date): AssistantOption[] {
  return SLOTS.map((slot) => ({
    id: slot.id,
    label: slot.label,
    emoji: slot.emoji,
    hint: isStudioZone(zone)
      ? `${formatHour(slot.from)} – ${formatHour(slot.to)}`
      : `${studioWindowInZone(now, zone, slot.from, slot.to)} your time`,
  }));
}

function formatHour(hour: number) {
  const h = hour % 12 || 12;
  return `${h} ${hour < 12 || hour === 24 ? 'AM' : 'PM'}`;
}

export function assistantSteps(
  intent: AssistantIntent,
  zone: string,
  now: Date,
  /** The chosen question topic, which decides whether body details are useful. */
  topic?: string,
): AssistantStep[] {
  const place: AssistantStep = {
    id: 'place',
    prompt: 'Where would you like to train?',
    kind: 'choice',
    options: PLACES,
  };
  const goal: AssistantStep = {
    id: 'goal',
    prompt: 'What is your main goal?',
    kind: 'choice',
    options: GOALS,
  };
  const slot: AssistantStep = {
    id: 'slot',
    prompt: isStudioZone(zone)
      ? 'When suits you best?'
      : `When suits you best? Times are shown in ${zoneCity(zone)} time.`,
    kind: 'choice',
    options: slotOptions(zone, now),
  };
  switch (intent) {
    case 'demo':
      return [place, goal, BODY_STEP, slot];
    case 'pricing':
      return [place, goal, BODY_STEP];
    case 'challenge':
      return [
        { id: 'level', prompt: 'How active are you right now?', kind: 'choice', options: LEVELS },
        place,
        BODY_STEP,
        slot,
      ];
    case 'question':
      return [
        { id: 'topic', prompt: 'What is your question about?', kind: 'choice', options: TOPICS },
        {
          id: 'question',
          prompt: 'Type your question. A coach will reply on WhatsApp.',
          kind: 'text',
          placeholder: 'For example: my lower back feels tight after squats',
        },
        ...(topic === 'fat-loss' || topic === 'nutrition' || topic === 'strength'
          ? [BODY_STEP]
          : []),
      ];
    case 'office':
      return [
        { id: 'reason', prompt: 'How can the office help?', kind: 'choice', options: REASONS },
      ];
  }
}

const label = (options: AssistantOption[], id?: string) =>
  options.find((option) => option.id === id)?.label;

const OPENERS: Record<AssistantIntent, string> = {
  demo: 'I would like to book a free trial session.',
  question: 'I have a question for a coach.',
  pricing: 'I would like to know your plans and pricing.',
  challenge: 'I would like to join this month’s challenge.',
  office: 'I would like to talk to the studio office.',
};

/** The finished conversation as labelled rows, for the summary card and the message. */
export function assistantSummary(answers: AssistantAnswers, zone: string, now: Date) {
  const rows: { label: string; value: string }[] = [];
  const add = (title: string, value?: string) => {
    if (value?.trim()) rows.push({ label: title, value: value.trim() });
  };
  add('Name', answers.name);
  add('Phone', answers.phone);
  add('Program', answers.program);
  add('Plan', answers.plan);
  add('Challenge', answers.challenge);
  add('Coach', answers.coach);
  add('Level', label(LEVELS, answers.level));
  add('Train', label(PLACES, answers.place));
  add('Goal', label(GOALS, answers.goal));
  add('About', label(TOPICS, answers.topic) ?? label(REASONS, answers.reason));
  add('Height', answers.heightCm ? `${answers.heightCm} cm` : undefined);
  add('Weight', answers.weightKg ? `${answers.weightKg} kg` : undefined);
  const slot = SLOTS.find((option) => option.id === answers.slot);
  if (slot) {
    const studio = `${slot.label}, ${formatHour(slot.from)} – ${formatHour(slot.to)} IST`;
    add(
      'Preferred time',
      isStudioZone(zone)
        ? studio
        : `${studio} (${studioWindowInZone(now, zone, slot.from, slot.to)} ${zoneCity(zone)} time)`,
    );
  }
  if (!isStudioZone(zone)) add('Based in', `${zoneCity(zone)} (${zone})`);
  return rows;
}

/** The WhatsApp (or email) message for a finished conversation. */
export function assistantMessage(answers: AssistantAnswers, zone: string, now: Date) {
  const intent = answers.intent ?? 'office';
  const lines = [`Hi Geez Squad! 👋 ${OPENERS[intent]}`];
  for (const row of assistantSummary(answers, zone, now))
    lines.push(`• ${row.label}: ${row.value}`);
  if (answers.callback === 'yes' && answers.phone)
    lines.push('', `Please call me back on ${answers.phone}.`);
  if (answers.question?.trim()) lines.push('', answers.question.trim());
  return lines.join('\n');
}

/** A quick, general coaching tip shown while the visitor waits for a coach's reply. */
export function assistantTip(answers: AssistantAnswers): { title: string; text: string } | null {
  if (answers.intent !== 'question') return null;
  switch (answers.topic) {
    case 'mobility':
      return {
        title: 'Coach tip: a 5-minute daily reset',
        text: '10 slow cat–cows, 5 world’s greatest stretches a side and a 60-second deep squat hold. Do it every morning for two weeks and feel the difference.',
      };
    case 'strength':
      return {
        title: 'Coach tip: own the pattern first',
        text: 'Three sets of eight goblet squats with a three-second lowering phase build more strength than heavy, rushed reps.',
      };
    case 'fat-loss':
      return {
        title: 'Coach tip: the boring basics win',
        text: 'Around 8,000 steps a day, protein at every meal and strength training three times a week. Consistency beats intensity.',
      };
    case 'nutrition':
      return {
        title: 'Coach tip: build your plate',
        text: 'Half vegetables, a palm of protein (eggs, paneer, dal, chicken or fish) and a fist of rice or two rotis. Drink water before you reach for a snack.',
      };
    case 'pain':
      return {
        title: 'Safety first',
        text: 'Sharp pain, pain that lasts more than a few days or pain that wakes you at night needs a doctor or physiotherapist first. Our coaches then train around their advice.',
      };
    default:
      return null;
  }
}

export const assistantContact = studioContact;
