import { MOBILITY_TESTS, type MobilityScores } from './studio-floor';

type Screen = { assessedOn: string; scores: MobilityScores | null; total: number };

export function compareMobility(history: Screen[]) {
  // Both endpoints return newest first, breaking same-day ties by creation time.
  const [latest, previous] = history.filter(
    (screen): screen is Screen & { scores: MobilityScores } => screen.scores !== null,
  );
  if (!latest) return null;
  const movements = MOBILITY_TESTS.map(({ id, name, levels }) => {
    const score = latest.scores[id];
    const before = previous?.scores[id];
    return {
      id,
      name,
      score,
      description: levels[score],
      before,
      change: before === undefined ? null : score - before,
    };
  });
  return { latest, previous, movements, painful: movements.filter((row) => row.score === 0) };
}
