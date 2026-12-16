import type { compareMobility } from '@/lib/mobility-comparison';
import s from './mobility-comparison.module.css';

export function MobilityComparison({
  comparison,
}: {
  comparison: ReturnType<typeof compareMobility>;
}) {
  if (!comparison) return null;
  const { latest, previous, movements, painful } = comparison;
  return (
    <section className={s.panel} aria-label="Movement breakdown">
      <h3>{previous ? 'Movement changes' : 'First screen'}</h3>
      <p className={s.dates}>
        {previous ? (
          <>
            From {previous.assessedOn} to {latest.assessedOn}
          </>
        ) : (
          <>{latest.assessedOn} · Changes appear after the next screen.</>
        )}
      </p>
      {painful.length > 0 && (
        <p className={s.warning}>
          <strong>
            Pain reported during {painful.map((row) => row.name.toLowerCase()).join(', ')}.
          </strong>{' '}
          Stop the painful movement and consult a qualified health professional before repeating it.
        </p>
      )}
      <dl className={s.rows}>
        {movements.map(({ id, name, score, description, before, change }) => (
          <div key={id} className={s.row}>
            <dt>
              {name}
              <span>{description}</span>
            </dt>
            <dd>
              {before !== undefined && <span>{before} → </span>}
              {score}/3
              {change !== null && (
                <strong data-tone={score === 0 ? 'pain' : change > 0 ? 'up' : 'neutral'}>
                  {change === 0 ? 'Same' : change > 0 ? '+' + change : change}
                </strong>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
