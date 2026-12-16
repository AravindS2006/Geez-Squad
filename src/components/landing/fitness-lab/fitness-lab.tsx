'use client';
/**
 * The Fitness Lab on the landing page: the studio's mobility screen as a self-test, eight
 * calculators sharing one body profile (enter it once, metric or imperial), two planners with
 * a follow-along timer, and the program finder. Everything runs in the browser; nothing is
 * sent anywhere until the visitor chooses to book.
 */
import { useState } from 'react';
import { Activity, Calculator, CalendarRange, Compass, BookOpen, Dumbbell } from 'lucide-react';
import type { MobilityArea } from '@/lib/fitness-tools';
import { ExerciseGuide, Lessons } from './learn';
import { ProgramFinder } from '../program-finder';
import { BurnMeter } from '../burn-meter';
import { MobilityScreen } from './mobility-screen';
import { Calculators } from './calculators';
import { Planners } from './planners';
import { defaultProfile, type Profile } from './profile';
import s from '../landing.module.css';
import l from './fitness-lab.module.css';

const TABS = [
  { id: 'screen', label: 'Mobility screen', hint: '6 tests · 5 min', Icon: Activity },
  { id: 'calculators', label: 'Calculators', hint: '7 calculators', Icon: Calculator },
  { id: 'planners', label: 'Planners', hint: 'Week + routine', Icon: CalendarRange },
  { id: 'guide', label: 'Exercises', hint: 'Muscles & form', Icon: Dumbbell },
  { id: 'learn', label: 'Learn', hint: 'Lessons & quizzes', Icon: BookOpen },
  { id: 'finder', label: 'Find your program', hint: '30 seconds', Icon: Compass },
] as const;
type Tab = (typeof TABS)[number]['id'];

export function FitnessLab() {
  const [tab, setTab] = useState<Tab>('screen');
  const [profile, setProfile] = useState<Profile>(defaultProfile);
  const [routineAreas, setRoutineAreas] = useState<MobilityArea[] | null>(null);

  function focusTab(next: Tab) {
    setTab(next);
    requestAnimationFrame(() => document.getElementById(`lab-tab-${next}`)?.focus());
  }
  function onKeyDown(event: React.KeyboardEvent, index: number) {
    const delta = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (event.key === 'Home') focusTab(TABS[0].id);
    else if (event.key === 'End') focusTab(TABS[TABS.length - 1].id);
    else if (delta) focusTab(TABS[(index + delta + TABS.length) % TABS.length].id);
    else return;
    event.preventDefault();
  }

  return (
    <div className={l.lab}>
      <div className={l.tabs} role="tablist" aria-label="Fitness Lab tools">
        {TABS.map(({ id, label, hint, Icon }, index) => (
          <button
            key={id}
            id={`lab-tab-${id}`}
            type="button"
            role="tab"
            className={l.tab}
            aria-selected={tab === id}
            aria-controls={`lab-panel-${id}`}
            tabIndex={tab === id ? 0 : -1}
            onClick={() => setTab(id)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            <span className={l.tabIcon} aria-hidden="true">
              <Icon size={20} />
            </span>
            <span className={l.tabText}>
              <strong>{label}</strong>
              <small>{hint}</small>
            </span>
          </button>
        ))}
      </div>
      <div
        className={l.panel}
        role="tabpanel"
        id={`lab-panel-${tab}`}
        aria-labelledby={`lab-tab-${tab}`}
      >
        {tab === 'screen' && (
          <MobilityScreen
            onBuildRoutine={(areas) => {
              setRoutineAreas(areas);
              setTab('planners');
            }}
          />
        )}
        {tab === 'calculators' && <Calculators profile={profile} onProfile={setProfile} />}
        {tab === 'planners' && <Planners initialAreas={routineAreas} />}
        {tab === 'guide' && <ExerciseGuide />}
        {tab === 'learn' && <Lessons />}
        {tab === 'finder' && (
          <div className={s.playGrid}>
            <ProgramFinder />
            <BurnMeter />
          </div>
        )}
      </div>
      <p className={l.disclaimer}>
        Estimates for a coaching conversation, not medical advice. If a test hurts, stop and speak
        to a doctor or physiotherapist first.
      </p>
    </div>
  );
}
