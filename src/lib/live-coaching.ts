/**
 * Coach tools for live sessions: one-tap cues (sent through the normal private-cue path, so
 * they are persisted before anyone is notified) and an interval timer the coach can use to
 * pace a set, optionally announcing Work and Rest to the class as cues. Pure helpers.
 */
export type QuickCue = {
  id: string;
  label: string;
  text: string;
  group: 'Praise' | 'Form' | 'Pace';
};

export const QUICK_CUES: QuickCue[] = [
  { id: 'great', label: '🔥 Great form', text: '🔥 Great form, keep it up!', group: 'Praise' },
  { id: 'strong', label: '💪 Strong rep', text: '💪 Strong rep. That’s the one.', group: 'Praise' },
  {
    id: 'proud',
    label: '👏 Huge improvement',
    text: '👏 Huge improvement today.',
    group: 'Praise',
  },
  {
    id: 'deeper',
    label: '⬇️ Go deeper',
    text: '⬇️ A little deeper if it feels good.',
    group: 'Form',
  },
  { id: 'chest', label: '🧍 Chest up', text: '🧍 Chest up, back flat.', group: 'Form' },
  { id: 'heels', label: '🦶 Heels down', text: '🦶 Keep your heels down.', group: 'Form' },
  { id: 'knees', label: '🦵 Knees out', text: '🦵 Knees track over your toes.', group: 'Form' },
  { id: 'slow', label: '🐢 Slow down', text: '🐢 Slow it down, control every rep.', group: 'Pace' },
  { id: 'breathe', label: '🫁 Breathe', text: '🫁 Breathe out as you push.', group: 'Pace' },
  { id: 'rest', label: '⏱️ Rest 30 s', text: '⏱️ Take 30 seconds of rest.', group: 'Pace' },
  { id: 'last', label: '🏁 Last set', text: '🏁 Last set. Finish strong!', group: 'Pace' },
];

export type IntervalPreset = {
  id: string;
  label: string;
  workSeconds: number;
  restSeconds: number;
  rounds: number;
};

export const INTERVAL_PRESETS: IntervalPreset[] = [
  { id: 'tabata', label: 'Tabata 20/10 × 8', workSeconds: 20, restSeconds: 10, rounds: 8 },
  { id: '40-20', label: '40/20 × 6', workSeconds: 40, restSeconds: 20, rounds: 6 },
  { id: '45-15', label: '45/15 × 5', workSeconds: 45, restSeconds: 15, rounds: 5 },
  { id: 'emom', label: 'EMOM 60 s × 10', workSeconds: 60, restSeconds: 0, rounds: 10 },
];

export type IntervalState =
  | { phase: 'work' | 'rest'; round: number; remaining: number; total: number }
  | { phase: 'done'; round: number; remaining: 0; total: number };

/** Where an interval workout is after `elapsedSeconds` (whole seconds, from the start). */
export function intervalState(preset: IntervalPreset, elapsedSeconds: number): IntervalState {
  const cycle = preset.workSeconds + preset.restSeconds;
  const total = cycle * preset.rounds - preset.restSeconds;
  const elapsed = Math.max(0, Math.floor(elapsedSeconds));
  if (elapsed >= total) return { phase: 'done', round: preset.rounds, remaining: 0, total };
  const round = Math.floor(elapsed / cycle) + 1;
  const into = elapsed % cycle;
  return into < preset.workSeconds
    ? { phase: 'work', round, remaining: preset.workSeconds - into, total }
    : { phase: 'rest', round, remaining: cycle - into, total };
}

/** The class cue for a phase change, or null when nothing should be announced. */
export function phaseCue(preset: IntervalPreset, state: IntervalState) {
  if (state.phase === 'done') return `✅ Done! ${preset.rounds} rounds complete. Great work.`;
  if (state.phase === 'rest')
    return `😮‍💨 Rest ${preset.restSeconds} s. Round ${state.round + 1} next.`;
  return `⚡ Work! Round ${state.round} of ${preset.rounds}, ${preset.workSeconds} s.`;
}

export function formatSeconds(seconds: number) {
  const value = Math.max(0, Math.round(seconds));
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;
}
