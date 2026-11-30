/**
 * The landing page's "Find your program" quiz: three taps (goal, experience, where) to a
 * recommended program and the kind of coach to ask for. Pure and unit tested.
 */
import type { CoachFocus } from './landing-content';

export type FinderGoal = 'fat-loss' | 'strength' | 'mobility' | 'transformation' | 'performance';
export type FinderLevel = 'beginner' | 'intermediate' | 'advanced';
export type FinderPlace = 'studio' | 'online' | 'hybrid';

export const FINDER_QUESTIONS = [
  {
    id: 'goal',
    question: 'What do you want most?',
    options: [
      { id: 'fat-loss', label: 'Lose fat', emoji: '🔥' },
      { id: 'strength', label: 'Get strong', emoji: '💪' },
      { id: 'mobility', label: 'Move without pain', emoji: '🧘' },
      { id: 'transformation', label: 'Total transformation', emoji: '⭐' },
      { id: 'performance', label: 'Play my sport better', emoji: '⚡' },
    ],
  },
  {
    id: 'level',
    question: 'How much do you train now?',
    options: [
      { id: 'beginner', label: 'Starting out', emoji: '🌱' },
      { id: 'intermediate', label: 'Now and then', emoji: '🔁' },
      { id: 'advanced', label: 'Most weeks', emoji: '🚀' },
    ],
  },
  {
    id: 'place',
    question: 'Where would you train?',
    options: [
      { id: 'studio', label: 'At the studio', emoji: '🏋️' },
      { id: 'online', label: 'Online', emoji: '🌍' },
      { id: 'hybrid', label: 'Both', emoji: '🔁' },
    ],
  },
] as const;

export type FinderAnswers = { goal: FinderGoal; level: FinderLevel; place: FinderPlace };

export type FinderResult = {
  /** A program id from `programs` in landing-content. */
  program: string;
  /** A plan id from `plans` in landing-content. */
  plan: string;
  focus: CoachFocus;
  headline: string;
  why: string;
  weekly: string;
};

export function findProgram(answers: FinderAnswers): FinderResult {
  const { goal, level, place } = answers;
  const plan = place === 'online' ? 'online' : place === 'hybrid' ? 'hybrid' : 'transformation';
  const sessions = level === 'beginner' ? '3' : level === 'intermediate' ? '4' : '5';
  const weekly = `${sessions} sessions a week${place === 'online' ? ', live online' : place === 'hybrid' ? ', studio + online' : ' at the studio'}`;
  switch (goal) {
    case 'fat-loss':
      return {
        program: level === 'beginner' ? 'personal' : 'hiit',
        plan,
        focus: 'Combat & cardio',
        headline: level === 'beginner' ? 'Personal training, fat-loss focus' : 'HIIT & cardio',
        why:
          level === 'beginner'
            ? 'A coach beside you builds the habit and the technique first, so the fat loss lasts.'
            : 'Metabolic conditioning on top of strength work burns the most and keeps muscle.',
        weekly,
      };
    case 'strength':
      return {
        program: 'strength',
        plan,
        focus: 'Strength',
        headline: 'Strength & power',
        why: 'Progressive overload on the big lifts, coached rep by rep, week after week.',
        weekly,
      };
    case 'mobility':
      return {
        program: 'mobility',
        plan,
        focus: 'Mobility',
        headline: 'Yoga & mobility',
        why: 'Open up ankles, hips and spine first, then load them safely. Our mobility-first method.',
        weekly,
      };
    case 'transformation':
      return {
        program: 'transformation',
        plan: place === 'studio' ? 'transformation' : plan,
        focus: 'Transformation',
        headline: '12-week transformation',
        why: 'Training, nutrition and mindset coached together for a visible change in 12 weeks.',
        weekly,
      };
    case 'performance':
      return {
        program: 'athlete',
        plan,
        focus: 'Strength',
        headline: 'Athlete training',
        why: 'Speed, agility and explosive power, programmed around your sport and season.',
        weekly,
      };
  }
}
