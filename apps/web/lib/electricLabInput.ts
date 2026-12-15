import { FAULT_PART, TORCH_PARTS, type Part, type Terminal, type TorchPart, type WireId } from './circuit/circuitDomain';
import {
  EFFECTS,
  EXHIBITS,
  EXHIBIT_EFFECT,
  QUIZ,
  SAFETY_SCENARIOS,
  stageComplete,
  torchFault,
  type Effect,
  type ElectricAction,
  type ElectricState,
} from './electricLabLesson';
import { SNAP_RADIUS, targetsFor, type ElectricTargetId } from './electricLabScene';

/**
 * Pure input rules shared by the viewer's mouse, touch, keyboard and Quest controller paths: every path picks
 * a target id and asks this module what it means, so they cannot drift apart. Answers to questions only ever
 * come from `choicesFor` (HUD buttons), never from pointing at something. (Station 4's "which part?" is answered
 * by tapping the part itself, as the station asks; the HUD offers the same four parts as buttons.)
 */

export interface Choice {
  id: string;
  label: string;
  /** Icon key the viewer draws next to the label (never colour alone). */
  icon?: string;
  action: ElectricAction;
}

const TERMINAL_PART: Record<Terminal, Part> = {
  'battery+': 'battery', 'battery-': 'battery', switchA: 'switch', switchB: 'switch', bulbA: 'bulb', bulbB: 'bulb',
};

/** The lesson action a select (click, tap, Enter, trigger) on a target stands for, or null. */
export function actionForTarget(id: ElectricTargetId, state: ElectricState): ElectricAction | null {
  if (!targetsFor(state.scene).includes(id)) return null;
  const observed = state.evidence.includes('current-observed');
  const { current, build, materials, safety } = state;
  switch (id) {
    case 'big-cell':
      if (!observed || current.traced >= 3) return { type: 'toggle-big-cell' };
      return { type: 'trace', target: current.traced === 2 ? 'return' : 'cell' };
    case 'big-lamp':
      return current.traced < 3 ? { type: 'trace', target: 'lamp' } : null;
    case 'complete-a':
    case 'complete-b':
      return state.evidence.includes('path-traced') && !current.answered
        ? { type: 'answer-complete-path', option: id === 'complete-a' ? 0 : 1 }
        : null;
    case 'switch-lever':
      return build.placed.includes('switch') ? { type: 'toggle-switch' } : null;
    case 'tester':
      return materials.inSlot !== null ? { type: 'test-sample', sample: null } : null;
    case 'tray-conductor':
    case 'tray-insulator': {
      const sample = materials.inSlot;
      if (sample === null || materials.sorted.includes(sample)) return null;
      return { type: 'sort-sample', sample, tray: id === 'tray-conductor' ? 'conductor' : 'insulator' };
    }
    default:
      break;
  }
  const [kind, ...rest] = id.split('-');
  const value = rest.join('-');
  switch (kind) {
    case 'part':
    case 'slot':
      return build.placed.includes(value as Part) ? null : { type: 'place', part: value as Part };
    case 'sample': {
      const sample = value as (typeof materials.tested)[number];
      if (materials.sorted.includes(sample)) return null;
      return { type: 'test-sample', sample: materials.inSlot === sample ? null : sample };
    }
    case 'torch':
      return torchTap(value as TorchPart, state);
    case 'exhibit':
      return { type: 'toggle-exhibit', exhibit: value as (typeof EXHIBITS)[number] };
    case 'safety': {
      const scenario = Number(id.slice('safety-card-'.length)) as 0 | 1 | 2 | 3;
      return safety.answered[scenario] ? null : { type: 'open-card', scenario };
    }
    default:
      // Wire ends and terminals act as a pair: pick up an end, then choose a post (see dropResult).
      return null;
  }
}

/**
 * What letting go of a held part or wire end does. A part only goes into its own slot, within
 * SNAP_RADIUS.part; anywhere else it slides back to the tray. A wire end snaps to a post within
 * SNAP_RADIUS.wireEnd; let go anywhere else it comes off and lies loose.
 */
export function dropResult(
  kind: 'part' | 'wireEnd',
  snap: { id: ElectricTargetId; distance: number } | null,
  held?: Part | { wire: WireId; end: 0 | 1 },
): ElectricAction | 'return' {
  if (kind === 'part') {
    if (typeof held !== 'string' || !snap || snap.distance > SNAP_RADIUS.part || snap.id !== `slot-${held}`) return 'return';
    return { type: 'place', part: held };
  }
  if (!held || typeof held === 'string') return 'return';
  const onPost = snap && snap.id.startsWith('terminal-') && snap.distance <= SNAP_RADIUS.wireEnd;
  return { type: 'connect', wire: held.wire, end: held.end, terminal: onPost ? (snap.id.slice('terminal-'.length) as Terminal) : null };
}

/** A tap on a torch part: the button presses it (or is a suspect while looking); the faulty part, once found, is fixed. */
function torchTap(part: TorchPart, state: ElectricState): ElectricAction | null {
  const { phase } = state.torch;
  if (phase === 'find') return { type: 'inspect-part', part };
  if (part === 'button') return phase === 'press' || phase === 'retest' ? { type: 'press-torch' } : null;
  const fault = torchFault(state);
  return phase === 'fix' && fault !== null && FAULT_PART[fault] === part ? { type: 'fix-torch' } : null;
}

const TORCH_PART_WORDS: Record<TorchPart, string> = { cells: 'the cells', strip: 'the strip', button: 'the button', bulb: 'the bulb' };
const EFFECT_LABELS: Record<Effect, string> = { light: 'Light', movement: 'Movement', heat: 'Heat', magnetic: 'Magnetic effect' };
const LETTERS = ['a', 'b', 'c'] as const;

/** HUD choices: the loop pictures in station 1, the suspect parts in station 4, matching, safety, quiz. */
export function choicesFor(state: ElectricState): Choice[] {
  if (stageComplete(state)) return [];
  switch (state.scene) {
    case 'current':
      if (!state.evidence.includes('path-traced')) return [];
      return [
        { id: 'loop-closed', label: 'Closed loop', icon: 'loop-closed', action: { type: 'answer-complete-path', option: 0 } },
        { id: 'loop-gap', label: 'Loop with a gap', icon: 'loop-gap', action: { type: 'answer-complete-path', option: 1 } },
      ];
    case 'torch':
      if (state.torch.phase === 'lit') {
        return [{ id: 'next-torch', label: 'Next torch', icon: 'arrow-next', action: { type: 'next-torch' } }];
      }
      if (state.torch.phase !== 'find') return [];
      return TORCH_PARTS.map(part => ({
        id: `look-${part}`, label: `Look at ${TORCH_PART_WORDS[part]}`, icon: `torch-${part}`, action: { type: 'inspect-part', part },
      }));
    case 'uses': {
      const exhibit = EXHIBITS.find(e => state.uses.everOn.includes(e) && !state.uses.matched.includes(e));
      if (!exhibit) return [];
      const correct = EFFECTS.indexOf(EXHIBIT_EFFECT[exhibit]);
      const options = [0, 1, 2].map(k => EFFECTS[(correct + k) % EFFECTS.length]!).sort((a, b) => EFFECTS.indexOf(a) - EFFECTS.indexOf(b));
      return options.map(effect => ({
        id: `effect-${effect}`, label: EFFECT_LABELS[effect], icon: `effect-${effect}`, action: { type: 'match-effect', exhibit, effect },
      }));
    }
    case 'safety': {
      const scenario = state.safety.open as 0 | 1 | 2 | 3;
      if (state.safety.answered[scenario]) return [];
      return SAFETY_SCENARIOS[scenario]!.options.map((label, option) => ({
        id: `safety-${scenario}-${option}`, label, icon: `option-${LETTERS[option]}`,
        action: { type: 'safety-choice', scenario, option: option as 0 | 1 | 2 },
      }));
    }
    case 'quiz':
      return QUIZ[state.quiz.current]!.options.map((label, option) => ({
        id: `answer-${option}`, label, icon: `option-${LETTERS[option]}`, action: { type: 'answer', option },
      }));
    default:
      return [];
  }
}

/** Tab order for the keyboard: the station's targets, minus parts already placed and posts not on the board. */
export function keyboardOrder(state: ElectricState): ElectricTargetId[] {
  const placed = state.build.placed;
  return targetsFor(state.scene).filter(id => {
    if (id.startsWith('terminal-')) return placed.includes(TERMINAL_PART[id.slice('terminal-'.length) as Terminal]);
    if (id.startsWith('part-') || id.startsWith('slot-')) return !placed.includes(id.split('-')[1] as Part);
    return true;
  });
}

export type HudChoice = { label: string; action: ElectricAction } | 'show-me' | 'hint';

/**
 * The VR HUD's three choice slots. Pending answers always fill them whole (never trimmed, so the right answer
 * is always there; Show me lives on the HUD's Help button instead). With nothing to answer: Show me, Hint, Reset.
 * Nothing once the station is done.
 */
export function hudChoicesFor(state: ElectricState): HudChoice[] {
  // Four torch parts do not fit three slots, and a trimmed list could hide the faulty one: in VR the child points
  // at the part in the room instead.
  const pointInstead = state.scene === 'torch' && state.torch.phase === 'find';
  const answers = (pointInstead ? [] : choicesFor(state)).map(choice => ({ label: choice.label, action: choice.action }));
  if (answers.length > 0 || state.scene === 'quiz' || stageComplete(state)) return answers.slice(0, 3);
  return ['show-me', 'hint', { label: 'Reset', action: { type: 'reset-scene' } }];
}
