import { FAULT_PART, evaluateBuild, type Part, type Terminal, type TorchFault, type WireId } from './circuit/circuitDomain';
import {
  ELECTRIC_SCENES,
  EXHIBITS,
  QUIZ,
  SAFETY_SCENARIOS,
  TORCH_DONE,
  stageComplete,
  stationCircuit,
  torchFault,
  type ElectricAction,
  type ElectricSceneId,
  type ElectricState,
} from './electricLabLesson';
import { choicesFor } from './electricLabInput';
import type { ElectricTargetId } from './electricLabScene';

/**
 * Where-to-go-next guidance: the station roadmap, the step checklist for the current station and the one thing
 * to do now. Pure, so the browser overlay, the 3D arrow, the ghost wire and the VR HUD all say the same thing.
 */

/** The lab's canonical page: CBSE Class 6, Chapter 12, activity 1. */
export const ELECTRIC_LAB_HREF = '/simulations/c6-ch12-a01-electricity-and-circuits';
/** Where "Finish chapter" goes. */
export const ELECTRIC_CHAPTER_HREF = '/simulations#chapter-cbse-c6-electricity-and-circuits';

/** Short names for the roadmap, in lesson order. */
export const STATION_NAMES: Record<ElectricSceneId, string> = {
  current: 'What is current?',
  build: 'Build a circuit',
  materials: 'Conductors and insulators',
  torch: 'Fix the torch',
  uses: 'Electricity around us',
  safety: 'Safety',
  quiz: 'Quiz',
};

export type StationStatus = 'done' | 'current' | 'upcoming';
export interface GuideStep { label: string; done: boolean }
/** Same shape as CombustionGuide['next']. */
export type GuideNext =
  | { kind: 'act'; label: string }
  | { kind: 'choose'; label: string }
  | { kind: 'continue'; label: string }
  | { kind: 'finish'; label: string };

export interface ElectricGuide {
  stations: { id: ElectricSceneId; name: string; status: StationStatus }[];
  /** 1-based station number. */
  station: number;
  steps: GuideStep[];
  /** Index of the first step not yet done (steps.length when all are done). */
  stepIndex: number;
  next: GuideNext;
  /** Targets the 3D arrow hovers over; for a missing wire, [wire end, terminal] (the ghost wire joins them). */
  arrow: ElectricTargetId[] | null;
  offerShowMe: boolean;
}

const has = (state: ElectricState, id: string) => state.evidence.includes(id);

function stepsFor(state: ElectricState): GuideStep[] {
  switch (state.scene) {
    case 'current':
      return [
        { label: 'Switch on the big cell', done: has(state, 'current-observed') },
        { label: 'Trace the loop: cell, lamp, back to the cell', done: has(state, 'path-traced') },
        { label: 'Choose the loop that lets the lamp glow', done: has(state, 'complete-path-identified') },
      ];
    case 'build':
      return [
        { label: 'Put the battery, switch and bulb in their slots', done: has(state, 'components-placed') },
        { label: 'Join three wires into a loop and close the switch', done: has(state, 'circuit-closed-lit') },
        { label: 'Open the switch and watch the current stop', done: has(state, 'circuit-opened-stopped') },
      ];
    case 'materials':
      return [
        { label: 'Test the copper: take it out, then put it back', done: has(state, 'copper-tested') },
        { label: 'Test the rubber block', done: has(state, 'insulator-tested') },
        { label: 'Test two more samples', done: has(state, 'two-more-tested') },
        { label: 'Sort every sample into a tray', done: has(state, 'all-sorted-correctly') },
      ];
    case 'torch':
      return (['cell', 'contact', 'bulb'] as const).map((fault, i) => ({
        label: `Torch ${i + 1}: find and fix the fault`, done: has(state, `torch-${fault}-fixed`),
      }));
    case 'uses':
      return [
        { label: 'Switch on all four exhibits', done: has(state, 'all-exhibits-on') },
        { label: 'Match each exhibit to what the current does', done: has(state, 'effects-matched') },
      ];
    case 'safety':
      return SAFETY_SCENARIOS.map((_, i) => ({ label: `Card ${i + 1}: choose the safe thing to do`, done: has(state, `safety-choice-${i + 1}`) }));
    case 'quiz':
      return QUIZ.map((_, i) => ({ label: `Question ${i + 1} of ${QUIZ.length}`, done: state.quiz.complete || i < state.quiz.current }));
  }
}

const TERMINAL_ORDER: readonly Terminal[] = ['battery+', 'switchA', 'switchB', 'bulbA', 'bulbB', 'battery-'];

function buildArrow(state: ElectricState): ElectricTargetId[] | null {
  const b = state.build;
  const missing = (['battery', 'switch', 'bulb'] as const).find(part => !b.placed.includes(part));
  if (missing) return [`part-${missing}`, `slot-${missing}`];
  if (has(state, 'circuit-closed-lit')) return ['switch-lever'];
  const result = stationCircuit(state);
  if (result.status === 'short') {
    const wire = result.flowingWires[0];
    return wire ? [`wire-${wire}-0`, `wire-${wire}-1`] : null;
  }
  if (evaluateBuild({ ...b, switchClosed: true }).status === 'closed') return ['switch-lever'];
  const used = new Set(b.wires.flatMap(link => link.ends.filter((end): end is Terminal => end !== null)));
  for (const link of b.wires) {
    for (const end of [0, 1] as const) {
      if (link.ends[end] !== null) continue;
      const terminal = TERMINAL_ORDER.find(t => !used.has(t));
      return terminal ? [`wire-${link.wire}-${end}`, `terminal-${terminal}`] : [`wire-${link.wire}-${end}`];
    }
  }
  return null;
}

function arrowFor(state: ElectricState): ElectricTargetId[] | null {
  switch (state.scene) {
    case 'current': {
      if (!has(state, 'current-observed')) return ['big-cell'];
      if (state.current.traced < 3) return state.current.traced === 1 ? ['big-lamp'] : ['big-cell'];
      return ['complete-a', 'complete-b'];
    }
    case 'build':
      return buildArrow(state);
    case 'materials': {
      const m = state.materials;
      if (!has(state, 'copper-tested')) return m.inSlot === 'copper' ? ['tester'] : ['sample-copper'];
      if (!has(state, 'insulator-tested')) return ['sample-rubber'];
      if (!has(state, 'two-more-tested')) {
        return (['aluminium', 'steel', 'plastic', 'wood', 'glass'] as const)
          .filter(sample => !m.tested.includes(sample)).map(sample => `sample-${sample}` as const);
      }
      if (m.inSlot !== null && !m.sorted.includes(m.inSlot)) return ['tray-conductor', 'tray-insulator'];
      const next = (['copper', 'aluminium', 'steel', 'plastic', 'rubber', 'wood', 'glass'] as const).find(s => !m.sorted.includes(s));
      return next ? [`sample-${next}`] : null;
    }
    case 'torch': {
      const target = torchCoach(state)?.target;
      return target ? [target] : null;
    }
    case 'uses': {
      const off = EXHIBITS.find(exhibit => !state.uses.everOn.includes(exhibit));
      return off ? [`exhibit-${off}`] : null;
    }
    default:
      return null;
  }
}

/** A question that is about one object says which, in full, and the arrow points at that object. */
function questionFor(state: ElectricState): { label: string; arrow: ElectricTargetId[] } | null {
  if (state.scene === 'safety') {
    const open = state.safety.open as 0 | 1 | 2 | 3;
    return {
      label: `Card ${open + 1}: ${SAFETY_SCENARIOS[open]!.prompt} What is the safe thing to do?`,
      arrow: [`safety-card-${open}`],
    };
  }
  if (state.scene === 'torch') return { label: torchCoach(state)?.say ?? '', arrow: [] };
  if (state.scene === 'quiz') {
    const i = state.quiz.current;
    return { label: `Question ${i + 1} of ${QUIZ.length}: ${QUIZ[i]!.question}`, arrow: [] };
  }
  if (state.scene === 'uses') {
    const exhibit = EXHIBITS.find(e => state.uses.everOn.includes(e) && !state.uses.matched.includes(e));
    if (exhibit) return { label: `What does the current make the ${exhibit} do? Pick one.`, arrow: [`exhibit-${exhibit}`] };
  }
  return null;
}

export function guideFor(state: ElectricState): ElectricGuide {
  const index = ELECTRIC_SCENES.indexOf(state.scene);
  const stations = ELECTRIC_SCENES.map((id, i) => ({
    id,
    name: STATION_NAMES[id],
    status: (state.finished || i < index ? 'done' : i === index ? 'current' : 'upcoming') as StationStatus,
  }));
  const complete = stageComplete(state);
  const steps = stepsFor(state);
  if (complete) for (const step of steps) step.done = true;
  const firstOpen = steps.findIndex(step => !step.done);
  const stepIndex = firstOpen === -1 ? steps.length : firstOpen;
  const base = { stations, station: index + 1, steps, stepIndex, offerShowMe: state.offerShowMe };

  if (state.finished && state.scene === 'quiz') {
    return { ...base, next: { kind: 'finish', label: 'You finished the chapter! Press Finish chapter.' }, arrow: null };
  }
  if (complete) {
    const nextScene = ELECTRIC_SCENES[index + 1];
    const label = nextScene ? `Well done! Go to station ${index + 2}: ${STATION_NAMES[nextScene]}` : 'Well done!';
    return { ...base, next: { kind: 'continue', label }, arrow: null };
  }
  const current = steps[stepIndex]?.label ?? '';
  const arrow = arrowFor(state);
  if (choicesFor(state).length > 0) {
    const asked = questionFor(state);
    return {
      ...base,
      next: { kind: 'choose', label: asked?.label ?? `${current}: pick an answer` },
      // Station 1 and the torch keep their own arrow (the torch's lights the faulty part after two misses).
      arrow: state.scene === 'current' || state.scene === 'torch' ? arrow : asked?.arrow.length ? asked.arrow : null,
    };
  }
  return { ...base, next: { kind: 'act', label: current }, arrow };
}

// ------------------------------------------------------------------ station 2 build coach

/** What the child sees: each wire has its own colour, each end a number tag (1, 2), each post a tag. */
export const WIRE_COLOUR: Record<WireId, string> = { A: 'red', B: 'blue', C: 'black' };
export const POST_WORDS: Record<Terminal, string> = {
  'battery+': 'the + post on the battery', 'battery-': 'the − post on the battery',
  switchA: 'post A on the switch', switchB: 'post B on the switch', bulbA: 'post A on the bulb', bulbB: 'post B on the bulb',
};
/** Every wire end has one home post: + → switch → bulb → −. */
const HOME: Record<`${WireId}${0 | 1}`, Terminal> = {
  A0: 'battery+', A1: 'switchA', B0: 'switchB', B1: 'bulbA', C0: 'bulbB', C1: 'battery-',
};
const PART_WHY: Record<Part, string> = {
  battery: 'The battery is the push that moves charge around the circuit.',
  switch: 'The switch is a gate in the path: closed lets current through, open stops it.',
  bulb: 'The bulb glows only when current flows through it.',
};
const POST_WHY: Record<Terminal, string> = {
  'battery+': 'Current leaves the battery from its + side, so the path starts here.',
  switchA: 'The switch sits in the path, so it can open or close the loop.',
  switchB: 'This carries the path on from the switch towards the bulb.',
  bulbA: 'Current must go through the bulb to make it glow.',
  bulbB: 'This takes the path out of the bulb and back towards the battery.',
  'battery-': 'The last wire brings the current back to the − side. Now the loop is complete.',
};

export interface WireEnd { wire: WireId; end: 0 | 1 }
export interface BuildCoach {
  /** The one thing to do now, in the child's words ("Pick up the red wire at end 1"). */
  say: string;
  /** One or two short lines on why. */
  why: string;
  /** The object the arrow and highlight point at. */
  target: ElectricTargetId;
  /** The lesson action this step performs, when it is one action. */
  action?: ElectricAction;
  /** A wire end to pick up (the viewer holds it, then the next coach step joins it). */
  pick?: WireEnd;
}

const endName = (wire: WireId, end: 0 | 1) => `the ${WIRE_COLOUR[wire]} wire at end ${end + 1}`;

/**
 * Station 2's next single step for a child who knows nothing about circuits: parts first, then each wire end
 * to its home post in loop order, then close and open the switch. `held` is the wire end the child is holding.
 * Null outside station 2 or once the station is done.
 */
export function buildCoach(state: ElectricState, held: WireEnd | null): BuildCoach | null {
  if (state.scene !== 'build' || stageComplete(state)) return null;
  const b = state.build;
  const missing = (['battery', 'switch', 'bulb'] as const).find(part => !b.placed.includes(part));
  if (missing) {
    return { say: `Put the ${missing} on the board`, why: PART_WHY[missing], target: `part-${missing}`, action: { type: 'place', part: missing } };
  }
  if (held) {
    const terminal = HOME[`${held.wire}${held.end}`];
    return {
      say: `Join it to ${POST_WORDS[terminal]}`, why: POST_WHY[terminal], target: `terminal-${terminal}`,
      action: { type: 'connect', wire: held.wire, end: held.end, terminal },
    };
  }
  const result = stationCircuit(state);
  if (result.status === 'short') {
    const wrongEnd = misplacedEnds(state)[0];
    if (wrongEnd) {
      return {
        say: `Pick up ${endName(wrongEnd.wire, wrongEnd.end)}`,
        why: 'That wire skips the bulb, so the battery just heats up. Move it to its own post.',
        target: `wire-${wrongEnd.wire}-${wrongEnd.end}`, pick: wrongEnd,
      };
    }
  }
  if (has(state, 'circuit-closed-lit')) {
    return { say: 'Now open the switch', why: 'Watch the beads: the current stops everywhere at once.', target: 'switch-lever', action: { type: 'toggle-switch' } };
  }
  if (evaluateBuild({ ...b, switchClosed: true }).status === 'closed') {
    return { say: 'Close the switch', why: 'Closing the switch completes the loop, so current can flow and the bulb lights.', target: 'switch-lever', action: { type: 'toggle-switch' } };
  }
  const next = misplacedEnds(state)[0];
  if (!next) return null;
  return {
    say: `Pick up ${endName(next.wire, next.end)}`,
    why: `Look for the ${WIRE_COLOUR[next.wire]} wire and the tag ${next.end + 1} on its end.`,
    target: `wire-${next.wire}-${next.end}`, pick: next,
  };
}

/** Wire ends not on their home post, in loop order (+ → switch → bulb → −). */
function misplacedEnds(state: ElectricState): WireEnd[] {
  const out: WireEnd[] = [];
  for (const wire of ['A', 'B', 'C'] as const) {
    const link = state.build.wires.find(w => w.wire === wire)!;
    for (const end of [0, 1] as const) if (link.ends[end] !== HOME[`${wire}${end}`]) out.push({ wire, end });
  }
  return out;
}

// ------------------------------------------------------------------ station 4 torch coach

export interface TorchCoach { say: string; why: string; target: ElectricTargetId | null; action: ElectricAction | null }

/** The fix button's words for each fault (spec). */
const FIX_SAY: Record<TorchFault, string> = {
  cell: 'Put in a fresh cell', contact: 'Press the strip back', bulb: 'Fit a new bulb',
};
/** Why the fix works (spec), shown with the fix button. */
const FIX_WHY: Record<TorchFault, string> = {
  cell: 'A flat cell has no push left, so no charge moves anywhere.',
  contact: 'A gap breaks the path. Current needs a complete path, with no gaps.',
  bulb: 'The thin wire inside the bulb is broken, so the path breaks inside the bulb.',
};

/** Station 4's coach: one step at a time with its reason (null elsewhere, or once the station is done). */
export function torchCoach(state: ElectricState): TorchCoach | null {
  if (state.scene !== 'torch' || stageComplete(state)) return null;
  const { round, phase, misses } = state.torch;
  const roundFault = (['cell', 'contact', 'bulb'] as const)[round];
  const fault = torchFault(state) ?? roundFault;
  const part = `torch-${FAULT_PART[fault]}` as const;
  switch (phase) {
    case 'press':
      return {
        say: 'Press the torch button',
        why: round === 0 ? 'This torch will not light. Watch the beads when you press it.' : 'Here is another torch that will not light.',
        target: 'torch-button', action: { type: 'press-torch' },
      };
    case 'find':
      return {
        say: 'Which part stopped the current? Tap it.',
        why: fault === 'cell' ? 'No beads move at all. Which part gives the push?' : 'Look where the beads stop.',
        target: misses >= 2 ? part : null, action: null,
      };
    case 'fix':
      return { say: FIX_SAY[fault], why: FIX_WHY[fault], target: part, action: { type: 'fix-torch' } };
    case 'retest':
      return { say: 'Press the button again', why: 'Is the path complete now?', target: 'torch-button', action: { type: 'press-torch' } };
    case 'lit':
      return { say: 'Next torch', why: TORCH_DONE[roundFault], target: null, action: { type: 'next-torch' } };
  }
}

/** Ends a line with a full stop unless it already ends with one, a question mark or an exclamation mark. */
export function sentence(text: string): string {
  return /[.?!]$/.test(text) ? text : `${text}.`;
}

/** The headset hint line for a coach step: "Now: <step>. <reason>", without doubling a step's own full stop. */
export function coachHint(line: { say: string; why: string }): string {
  return `Now: ${sentence(line.say)} ${line.why}`;
}
