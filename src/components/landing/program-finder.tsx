'use client';
/**
 * "Find your program": three taps (goal, experience, where) to a recommended program, the
 * kind of coach to ask for and a weekly rhythm, with a burst of colour on the result. The
 * result books a free trial with the assistant, pre-filled.
 */
import { useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, RotateCcw } from 'lucide-react';
import { FINDER_QUESTIONS, findProgram, type FinderAnswers } from '@/lib/program-finder';
import { programs } from '@/lib/landing-content';
import { AssistantButton } from '@/components/assistant/assistant';
import s from './landing.module.css';

type Partial3 = Partial<Record<(typeof FINDER_QUESTIONS)[number]['id'], string>>;

export function ProgramFinder() {
  const [answers, setAnswers] = useState<Partial3>({});
  const step = FINDER_QUESTIONS.findIndex((q) => answers[q.id] === undefined);
  const done = step === -1;
  const result = done ? findProgram(answers as FinderAnswers) : null;
  const program = result ? programs.find((p) => p.id === result.program) : null;
  const question = done ? null : FINDER_QUESTIONS[step];
  return (
    <article className={s.playCard} aria-labelledby="finder-title">
      <header className={s.playHead}>
        <span className={s.playKicker}>30-second quiz</span>
        <h3 id="finder-title">Find your program</h3>
        <ol className={s.finderDots} aria-label={`Step ${done ? 3 : step + 1} of 3`}>
          {FINDER_QUESTIONS.map((q, i) => (
            <li key={q.id} data-state={answers[q.id] ? 'done' : i === step ? 'now' : undefined} />
          ))}
        </ol>
      </header>
      {question && (
        <div className={s.finderStep} key={question.id}>
          <p className={s.finderQuestion} aria-live="polite">
            {question.question}
          </p>
          <div className={s.finderOptions} role="group" aria-label={question.question}>
            {question.options.map((option, i) => (
              <button
                key={option.id}
                type="button"
                className={s.finderOption}
                style={{ '--i': i } as React.CSSProperties}
                onClick={() => setAnswers((current) => ({ ...current, [question.id]: option.id }))}
              >
                <span aria-hidden="true">{option.emoji}</span>
                {option.label}
              </button>
            ))}
          </div>
          {step > 0 && (
            <button
              type="button"
              className={s.finderBack}
              onClick={() =>
                setAnswers((current) => ({
                  ...current,
                  [FINDER_QUESTIONS[step - 1].id]: undefined,
                }))
              }
            >
              Back
            </button>
          )}
        </div>
      )}
      {result && program && (
        <div className={s.finderResult} aria-live="polite">
          <span className={s.burst} aria-hidden="true">
            {Array.from({ length: 12 }, (_, i) => (
              <i key={i} style={{ '--i': i } as React.CSSProperties} />
            ))}
          </span>
          <span className={s.playKicker}>Your match</span>
          <strong className={s.finderProgram}>{result.headline}</strong>
          <p>{result.why}</p>
          <ul className={s.finderFacts}>
            <li>
              <b>Rhythm</b>
              {result.weekly}
            </li>
            <li>
              <b>Coach</b>
              {result.focus} specialist
            </li>
          </ul>
          <div className={s.finderActions}>
            <AssistantButton
              className={s.ctaLime}
              preset={{
                intent: 'demo',
                program: program.name,
                place: (answers.place as string) ?? undefined,
                goal: answers.goal as string,
              }}
            >
              Book this free trial <ArrowUpRight size={17} aria-hidden="true" />
            </AssistantButton>
            <Link className={s.ctaGhost} href="/coaches">
              See the coaches
            </Link>
            <button type="button" className={s.finderBack} onClick={() => setAnswers({})}>
              <RotateCcw size={14} aria-hidden="true" /> Again
            </button>
          </div>
        </div>
      )}
    </article>
  );
}
