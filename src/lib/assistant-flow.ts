/**
 * The Geez Squad assistant: a short guided conversation (four or five taps) that ends in a
 * ready-to-send WhatsApp message to the studio office, with call and email as alternatives.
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
  kind: 'choice' | 'text';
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

const nameStep: AssistantStep = {
  id: 'name',
  prompt: 'Last one. What should we call you?',
  kind: 'text',
  placeholder: 'Your name (optional)',
  optional: true,
};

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

export function assistantSteps(intent: AssistantIntent, zone: string, now: Date): AssistantStep[] {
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
      return [place, goal, slot, nameStep];
    case 'pricing':
      return [place, goal, nameStep];
    case 'challenge':
      return [
        { id: 'level', prompt: 'How active are you right now?', kind: 'choice', options: LEVELS },
        place,
        slot,
        nameStep,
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
        nameStep,
      ];
    case 'office':
      return [
        { id: 'reason', prompt: 'How can the office help?', kind: 'choice', options: REASONS },
        nameStep,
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

/** The WhatsApp (or email) message for a finished conversation. */
export function assistantMessage(answers: AssistantAnswers, zone: string, now: Date) {
  const intent = answers.intent ?? 'office';
  const lines = [`Hi Geez Squad! 👋 ${OPENERS[intent]}`];
  const add = (title: string, value?: string) => {
    if (value?.trim()) lines.push(`• ${title}: ${value.trim()}`);
  };
  add('Name', answers.name);
  add('Program', answers.program);
  add('Plan', answers.plan);
  add('Challenge', answers.challenge);
  add('Coach', answers.coach);
  add('Level', label(LEVELS, answers.level));
  add('Train', label(PLACES, answers.place));
  add('Goal', label(GOALS, answers.goal));
  add('About', label(TOPICS, answers.topic) ?? label(REASONS, answers.reason));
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
