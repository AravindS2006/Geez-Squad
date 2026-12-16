import { useState } from 'react';
import { guide } from '@/lib/exercise-guide';
import s from './learn.module.css';

export function ExerciseGuide() {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const results = guide.filter(
    (item) =>
      (!category || category === item.group) &&
      [item.name, item.muscles, item.equipment]
        .join(' ')
        .toLowerCase()
        .includes(search.toLowerCase().trim()),
  );
  return (
    <section className={s.study}>
      <h3>Find a movement</h3>
      <div className={s.filters}>
        <label>
          Exercise, muscle or equipment
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Try glutes, squat or mat"
          />
        </label>
        <label>
          Training area
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">All areas</option>
            {[...new Set(guide.map((item) => item.group))].sort().map((group) => (
              <option key={group}>{group}</option>
            ))}
          </select>
        </label>
      </div>
      <p role="status">{results.length} movements · Choose one for technique and alternatives.</p>
      <div className={s.library}>
        {results.map((item) => (
          <details key={item.id}>
            <summary>
              {item.name}
              <span>{item.muscles}</span>
            </summary>
            <p>{item.equipment}</p>
            <ol>
              {item.instructions.slice(item.profileId ? 1 : 0).map((text, index) => (
                <li key={index}>{text}</li>
              ))}
            </ol>
            <p>{item.caution}</p>
            <strong>Another option</strong>
            <p>{item.alternative}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

const lessons = [
  {
    title: 'Reading a mobility screen',
    body: 'A total score can hide changes in opposite directions. Compare each movement under similar conditions. If a knee-to-wall test feels easier but shoulder reach hurts, stop the painful test and discuss it with a clinician. The screen cannot diagnose the cause.',
    question: 'What should you do if a test causes pain?',
    answers: ['Repeat it to confirm the score', 'Stop and seek professional advice'],
    correct: 1,
    reason: 'A change in the overall score cannot rule out an injury.',
  },
  {
    title: 'Choosing your next load',
    body: 'Reps in reserve (RIR) estimates how many more technically sound repetitions you could have completed. If your plan calls for eight repetitions with two in reserve, stop after eight when you could still manage about two more. Log the load, reps and effort. Progress one variable at a time when the movement is consistent.',
    question: 'You finish eight reps and estimate two good reps remain. What is your RIR?',
    answers: ['2', '8', '10'],
    correct: 0,
    reason: 'Count the clean repetitions left, not the ones already completed.',
  },
  {
    title: 'Cardio at a conversational pace',
    body: 'During moderate aerobic activity you can usually talk in sentences but singing is difficult. During vigorous activity, only a few words may be comfortable. Start with short sessions and build gradually. Stop and seek urgent medical help for chest pain or fainting.',
    question: 'Which matches the usual talk test for moderate effort?',
    answers: ['Only a few words', 'Speaking comfortably but struggling to sing'],
    correct: 1,
    reason: 'The talk test is a practical estimate of effort.',
    source: 'https://www.cdc.gov/physical-activity-basics/measuring/index.html',
    sourceName: 'CDC guidance on exercise intensity',
  },
  {
    title: 'Building a meal around familiar foods',
    body: 'A practical starting point for lunch is rice with sambar, a vegetable poriyal and a protein source such as chickpeas, paneer, eggs or fish. Portions vary with appetite, activity and individual needs. Record cooked amounts consistently and account for oil, coconut and sides when reviewing estimates.',
    question: 'What makes two food journal entries easier to compare?',
    answers: ['Consistent portions and preparation notes', 'Using the dish name alone'],
    correct: 0,
    reason: 'The same recipe can vary widely in portion size and ingredients.',
    source: 'https://www.who.int/news-room/fact-sheets/detail/healthy-diet',
    sourceName: 'WHO guidance on healthy eating',
  },
  {
    title: 'Recovery between sessions',
    body: 'Compare energy, sleep and soreness across several days. When sleep has been poor and familiar weights feel unusually heavy, tell your coach before the session. A shorter or lighter session can help maintain the habit. Persistent pain or unexplained exhaustion deserves professional attention.',
    question: 'Which observation is most useful for a coach adjusting today’s session?',
    answers: [
      'A single missed personal record',
      'Several poor nights and unusually high effort at familiar loads',
    ],
    correct: 1,
    reason: 'Repeated changes give the coach more context than a single result.',
  },
  {
    title: 'Before taking a supplement',
    body: 'Check the active ingredients, serving size and whether other products contain the same ingredients. A sports supplement can interact with medicines and may contain undeclared substances. Ask a qualified clinician or dietitian about suitability, especially during pregnancy, for teenagers or if you take medication.',
    question: 'A pre-workout and a drink both contain caffeine. What should you check?',
    answers: [
      'Total caffeine from both products and other sources',
      'Only the serving size of the pre-workout',
    ],
    correct: 0,
    reason: 'Different products can contribute to the same daily intake.',
    source: 'https://ods.od.nih.gov/factsheets/ExerciseAndAthleticPerformance-Consumer/',
    sourceName: 'NIH guidance on exercise supplements',
  },
];
export function Lessons() {
  const [index, select] = useState(0);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const lesson = lessons[index];
  const answer = answers[index];
  return (
    <section className={s.study}>
      <h3>Training essentials</h3>
      <p role="status">
        {lessons.filter((item, i) => item.correct === answers[i]).length} of {lessons.length}{' '}
        correct this visit
      </p>
      <div className={s.grid}>
        <div className={s.menu}>
          {lessons.map((item, i) => (
            <button key={item.title} aria-pressed={index === i} onClick={() => select(i)}>
              {i + 1}. {item.title}
            </button>
          ))}
        </div>
        <article>
          <h3>{lesson.title}</h3>
          <p>{lesson.body}</p>
          {lesson.source && (
            <a href={lesson.source} target="_blank" rel="noreferrer">
              {lesson.sourceName}
            </a>
          )}
          <h4>{lesson.question}</h4>
          {lesson.answers.map((option, i) => (
            <button
              key={option}
              aria-pressed={answer === i}
              onClick={() => setAnswers({ ...answers, [index]: i })}
            >
              {option}
            </button>
          ))}
          <p aria-live="polite">
            {answer !== undefined && (
              <>
                <strong>{answer === lesson.correct ? 'Correct. ' : 'Try again. '}</strong>
                {lesson.reason}
              </>
            )}
          </p>
        </article>
      </div>
    </section>
  );
}
