/**
 * Lets other landing sections open a Fitness Lab tool with a choice already made (the hero
 * goal circles open the week planner on the chosen goal). A window event keeps the two
 * client islands independent; the lab opens the tool and scrolls it into view.
 */
import type { TrainingGoal } from '@/lib/fitness-tools';

export const LAB_EVENT = 'geez:open-lab';
export type LabRequest = { tab: 'planners'; goal: TrainingGoal };

export function openFitnessLab(request: LabRequest) {
  window.dispatchEvent(new CustomEvent<LabRequest>(LAB_EVENT, { detail: request }));
}

/** Scrolls an element into view, without smooth motion for reduced-motion visitors. */
export function revealInLab(id: string) {
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  document.getElementById(id)?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
}
