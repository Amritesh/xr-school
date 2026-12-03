import {
  COMBUSTION_SCENES,
  QUIZ,
  SAFETY_SCENARIOS,
  USES,
  USE_PURPOSES,
  ZONES,
  combustionCanContinue,
  type CombustionSceneId,
  type CombustionState,
  type Use,
} from './combustionLabLesson';
import { choicesFor, suggestedTarget, targetButtonLabel } from './combustionLabInput';
import { targetsFor, type CombustionTargetId } from './combustionLabScene';

/**
 * Where-to-go-next guidance: the station roadmap, the step checklist for the current station, and the one
 * thing to do now. Pure, so the browser overlay, the 3D arrow and the VR HUD all say the same thing.
 */

/** The lab's canonical page: CBSE Class 8 Science, Chapter 6, activity 1. */
export const COMBUSTION_LAB_HREF = '/simulations/c8-ch06-a01-combustion-and-ignition-temperature';
/** Where "Finish chapter" goes: the Combustion and Flame chapter in the curriculum. */
export const COMBUSTION_CHAPTER_HREF = '/simulations#chapter-cbse-c8-combustion-and-flame';

/** Short names for the roadmap, in lesson order. */
export const STATION_NAMES: Record<CombustionSceneId, string> = {
  intro: 'The candle',
  triangle: 'Fire triangle',
  zones: 'Flame zones',
  types: 'Clean or sooty',
  uses: 'Everyday uses',
  safety: 'Fire safety',
  quiz: 'Quiz',
};

export type StationStatus = 'done' | 'current' | 'upcoming';

export interface GuideStep {
  label: string;
  done: boolean;
}

export type GuideNext =
  /** Point at something in the lab (or press its button). */
  | { kind: 'act'; label: string }
  /** Pick one of the answers on screen (or on the headset panel). */
  | { kind: 'choose'; label: string }
  /** This station is done: go on to the next one. */
  | { kind: 'continue'; label: string }
  /** The whole chapter is done. */
  | { kind: 'finish'; label: string };

export interface CombustionGuide {
  stations: { id: CombustionSceneId; name: string; status: StationStatus }[];
  /** 1-based station number. */
  station: number;
  steps: GuideStep[];
  /** Index of the first step not yet done (steps.length when all are done). */
  stepIndex: number;
  next: GuideNext;
  /** Targets the 3D arrow hovers over (their centre), or null for no arrow. */
  arrow: CombustionTargetId[] | null;
  /** The tray button to pulse, if the next thing to do has one. */
  trayLabel?: string;
}

const USE_EXHIBITS: Record<Use, string> = {
  cooking: 'gas stove',
  transport: 'engine',
  heating: 'boiler',
  electricity: 'power station',
};

function stepsFor(state: CombustionState): GuideStep[] {
  switch (state.scene) {
    case 'intro': {
      const found = state.intro.found;
      return [
        { label: 'Find the fuel (what burns)', done: found.includes('wax') },
        { label: 'Find where the oxygen comes from', done: found.includes('air') },
        { label: 'Find the heat', done: found.includes('flame') },
      ];
    }
    case 'triangle': {
      const t = state.triangle;
      return [
        { label: 'Take the fuel token out', done: t.everRemoved.includes('fuel') },
        { label: 'Take the oxygen token out', done: t.everRemoved.includes('oxygen') },
        { label: 'Take the heat token out', done: t.everRemoved.includes('heat') },
        { label: 'Put the tokens back to relight the flame', done: combustionCanContinue(state) },
      ];
    }
    case 'zones': {
      const z = state.zones;
      return [
        ...ZONES.map(zone => ({ label: `Look at the ${zone} zone`, done: z.inspected.includes(zone) })),
        { label: 'Choose the hottest zone', done: z.hottest },
        { label: 'Choose the bright yellow zone', done: z.luminous },
      ];
    }
    case 'types':
      return [
        { label: 'Choose the display with more complete combustion', done: state.types.chosen },
        { label: 'Show what each flame makes', done: state.types.revealed },
      ];
    case 'uses':
      return USES.map(use => ({
        label: `Select the ${USE_EXHIBITS[use]}: ${USE_PURPOSES[use].toLowerCase()}`,
        done: state.uses.matched.includes(use),
      }));
    case 'safety':
      return SAFETY_SCENARIOS.map((_, index) => ({
        label: `Situation ${index + 1}: choose the safe thing to do`,
        done: Boolean(state.safety.answered[index]),
      }));
    case 'quiz':
      return QUIZ.map((_, index) => ({
        label: `Question ${index + 1} of ${QUIZ.length}`,
        done: state.quiz.complete || index < state.quiz.current,
      }));
  }
}

export function guideFor(state: CombustionState): CombustionGuide {
  const index = COMBUSTION_SCENES.indexOf(state.scene);
  const finished = state.quiz.complete;
  const stations = COMBUSTION_SCENES.map((id, i) => ({
    id,
    name: STATION_NAMES[id],
    status: (finished || i < index ? 'done' : i === index ? 'current' : 'upcoming') as StationStatus,
  }));
  const steps = stepsFor(state);
  const canContinue = combustionCanContinue(state);
  // Station complete: every step reads as done even if the learner got there another way.
  if (canContinue || finished) for (const step of steps) step.done = true;
  const firstOpen = steps.findIndex(step => !step.done);
  const stepIndex = firstOpen === -1 ? steps.length : firstOpen;
  const base = { stations, station: index + 1, steps, stepIndex };

  if (finished) return { ...base, next: { kind: 'finish', label: 'You finished the chapter! Press Finish chapter.' }, arrow: null };
  if (canContinue) {
    const nextScene = COMBUSTION_SCENES[index + 1]!;
    return {
      ...base,
      next: { kind: 'continue', label: `Well done! Go to station ${index + 2}: ${STATION_NAMES[nextScene]}` },
      arrow: null,
    };
  }

  const current = steps[stepIndex]?.label ?? '';
  const targets = targetsFor(state.scene);
  if (choicesFor(state).length > 0) {
    // Displays can also be pointed at; otherwise the answer buttons are the only place to look.
    const arrow = state.scene === 'types' && !state.types.chosen ? (['display-blue', 'display-yellow'] as CombustionTargetId[]) : null;
    return { ...base, next: { kind: 'choose', label: `${current}: pick an answer` }, arrow };
  }

  const suggested = suggestedTarget(state);
  if (suggested) {
    const label = suggested === 'triangle-reset' ? 'Put the tokens back to relight the flame' : current;
    return { ...base, next: { kind: 'act', label }, arrow: [suggested], trayLabel: targetButtonLabel(suggested) };
  }
  // Discovery steps (the candle) point at the whole exhibit, never at the one right answer.
  const where = state.scene === 'intro' ? ': click it on the candle' : '';
  return { ...base, next: { kind: 'act', label: `${current}${where}` }, arrow: targets.length ? [...targets] : null };
}
