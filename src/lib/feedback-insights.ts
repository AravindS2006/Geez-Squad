import { dimensions, satisfaction, type Review } from './feedback';

// Small on-device multinomial naive Bayes model. Keep feedback off third-party services.
// Negated terms are features in their own right. Abstain on unfamiliar or mixed wording.
function features(text: string) {
  return (
    text
      .toLowerCase()
      .replace(/n’t|n't/g, ' not')
      .replace(/\b(not|never|no)\s+/g, 'not_')
      .match(/[a-z_]+/g) ?? []
  );
}
function train(samples: string) {
  const words = features(samples);
  const counts = new Map<string, number>();
  for (const word of words) counts.set(word, (counts.get(word) ?? 0) + 1);
  return { counts, total: words.length };
}
const good = train(
  `Great coach. Excellent guidance. Loved the workout. Friendly and supportive. I am happy. Very satisfied. Felt safe. Clear instructions. Helpful and patient. Good communication. Amazing progress. Fun and motivating. Enjoyed training. Attentive, encouraging and kind. Best experience. Fantastic session. Perfect. Highly recommend. Wonderful. Awesome. Love it. Thank you. Not bad. Easy to follow. Great plan. Helpful corrections. Good attention.`,
);
const bad = train(
  `Bad coach. Poor guidance. Hated the workout. Rude and dismissive. I am unhappy. Very dissatisfied. Felt unsafe. Confusing instructions. Unhelpful and impatient. Poor communication. Disappointed. Boring and frustrating. Painful training. Late, rushed and careless. Worst experience. Terrible session. Awful. Not recommend. Disappointing. Not happy. Not good. Not helpful. Not satisfied. Ignored me. No attention. No progress. Hurt. Unclear plan. Too fast. Not friendly. Not great. Not safe. Cancelled. Upset. Angry. Hate it.`,
);
const size = new Set([...good.counts.keys(), ...bad.counts.keys()]).size;
export function sentiment(text: string) {
  if (!text.trim()) return '';
  let score = 0;
  for (const term of features(text)) {
    if (!good.counts.has(term) && !bad.counts.has(term)) continue;
    const probability = (model: typeof good) =>
      ((model.counts.get(term) ?? 0) + 1) / (size + model.total);
    score += Math.log(probability(good) / probability(bad));
  }
  return score > 0.52 ? 'Positive' : score < -0.52 ? 'Negative' : 'Unclear';
}
export const concern = (r: Review) =>
  r.coachRating <= 2 ||
  r.overallRating === 1 ||
  r.recommendCoach === false ||
  sentiment(r.comments) === 'Negative';
export const keys = Object.keys(dimensions) as (keyof typeof dimensions)[];
export function report(rows: Review[]) {
  const values = [
    [
      'Submitted (IST)',
      'Coach',
      'Client',
      'Anonymous to coach',
      ...keys.map((k) => dimensions[k]),
      'Overall',
      'Recommend',
      'Positives',
      'Improvements',
      'Comments',
      'Estimated sentiment',
      'Coach response',
    ],
    ...rows.map((r) => [
      r.date,
      r.coach,
      r.client,
      r.anonymous,
      ...keys.map((k) => r[k]),
      satisfaction[r.overallRating - 1],
      r.recommendCoach ?? '',
      r.positive.join(' | '),
      r.improve.join(' | '),
      r.comments,
      sentiment(r.comments),
      r.reply,
    ]),
  ];
  return values
    .map((row) =>
      row
        .map((v) => {
          const cell = String(v);
          return '"' + (/^\s*[=+@-]/.test(cell) ? "'" : '') + cell.replaceAll('"', '""') + '"';
        })
        .join(','),
    )
    .join('\r\n');
}
