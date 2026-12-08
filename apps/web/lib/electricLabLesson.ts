/**
 * Lesson state for the Electric Current lab ("The Mystery of the Missing Current").
 * Pure reducer: the scene module and viewer only read this state and dispatch actions.
 * Stations, evidence and wording follow docs/superpowers/specs/2026-12-08-electric-current-chapter-design.md
 * and the owner brief docs/superpowers/specs/2026-12-08-electric-current-brief.md.
 */
import {
  FAULT_PART,
  SAMPLES,
  TORCH_PARTS,
  TORCH_ROUNDS,
  evaluateBigLoop,
  evaluateBuild,
  evaluateTester,
  evaluateTorch,
  isConductor,
  type CircuitResult,
  type Part,
  type Sample,
  type Terminal,
  type TorchFault,
  type TorchPart,
  type WireId,
  type WireLink,
} from './circuit/circuitDomain';

export const ELECTRIC_SCENES = ['current', 'build', 'materials', 'torch', 'uses', 'safety', 'quiz'] as const;
export type ElectricSceneId = (typeof ELECTRIC_SCENES)[number];
export type Exhibit = 'lamp' | 'fan' | 'kettle' | 'magnet';
export type Effect = 'light' | 'movement' | 'heat' | 'magnetic';
export type TraceTarget = 'cell' | 'lamp' | 'return';
/** Station 4, each round: press → find the faulty part → fix it → press again → lit. */
export type TorchPhase = 'press' | 'find' | 'fix' | 'retest' | 'lit';

export const EXHIBITS: readonly Exhibit[] = ['lamp', 'fan', 'kettle', 'magnet'];
export const EFFECTS: readonly Effect[] = ['light', 'movement', 'heat', 'magnetic'];
export const EXHIBIT_EFFECT: Record<Exhibit, Effect> = { lamp: 'light', fan: 'movement', kettle: 'heat', magnet: 'magnetic' };
export const TRACE_ORDER: readonly TraceTarget[] = ['cell', 'lamp', 'return'];
const PARTS: readonly Part[] = ['battery', 'switch', 'bulb'];
/** Show me wires the loop this way: + → switch → bulb → −. */
const GUIDE_WIRING: readonly (readonly [WireId, Terminal, Terminal])[] = [
  ['A', 'battery+', 'switchA'], ['B', 'switchB', 'bulbA'], ['C', 'bulbB', 'battery-'],
];
const TERMINAL_PART: Record<Terminal, Part> = {
  'battery+': 'battery', 'battery-': 'battery', switchA: 'switch', switchB: 'switch', bulbA: 'bulb', bulbB: 'bulb',
};
const OTHER_TESTS: readonly Sample[] = SAMPLES.filter(sample => sample !== 'copper' && sample !== 'rubber');

export type ElectricAction =
  | { type: 'continue' } | { type: 'back' } | { type: 'reset-scene' } | { type: 'show-me' } | { type: 'goto'; scene: ElectricSceneId }
  | { type: 'toggle-big-cell' } | { type: 'trace'; target: TraceTarget } | { type: 'answer-complete-path'; option: 0 | 1 }
  | { type: 'place'; part: Part } | { type: 'connect'; wire: WireId; end: 0 | 1; terminal: Terminal | null } | { type: 'toggle-switch' }
  | { type: 'test-sample'; sample: Sample | null } | { type: 'sort-sample'; sample: Sample; tray: 'conductor' | 'insulator' }
  | { type: 'press-torch' } | { type: 'inspect-part'; part: TorchPart } | { type: 'fix-torch' } | { type: 'next-torch' }
  | { type: 'toggle-exhibit'; exhibit: Exhibit } | { type: 'match-effect'; exhibit: Exhibit; effect: Effect }
  | { type: 'open-card'; scenario: 0 | 1 | 2 | 3 } | { type: 'safety-choice'; scenario: 0 | 1 | 2 | 3; option: 0 | 1 | 2 }
  | { type: 'answer'; option: number };

type Question = { readonly question: string; readonly options: readonly [string, string, string]; readonly correct: 0 | 1 | 2; readonly hint: string };
type Choice = { readonly prompt: string; readonly options: readonly [string, string, string]; readonly correct: 0 | 1 | 2; readonly hint: string };

/** The four scenario cards: wet hands, frayed cable, object near socket, appliance near water. */
export const SAFETY_SCENARIOS: readonly Choice[] = [
  { prompt: 'Your hands are wet and you want to switch on a lamp.',
    options: ['Switch it on quickly', 'Dry your hands first, or ask an adult', 'Use your elbow instead'], correct: 1,
    hint: 'Water helps electricity reach you. Dry your hands, or ask an adult.' },
  { prompt: 'A cable is frayed and you can see the wires inside.',
    options: ['Stay away from it and tell an adult', 'Wrap it with tape yourself', 'Keep using it carefully'], correct: 0,
    hint: 'Never touch or fix a damaged cable. Stay away and tell an adult.' },
  { prompt: 'A friend wants to poke a pencil into a socket.',
    options: ['Help them do it', 'Watch from close by', 'Stop, stay away and tell an adult'], correct: 2,
    hint: 'Nothing goes into a socket except a plug. Stay away and tell an adult.' },
  { prompt: 'A radio is plugged in right next to a full sink.',
    options: ['Leave it and tell an adult', 'Move it with wet hands', 'Fill the sink higher'], correct: 0,
    hint: 'Electricity and water do not mix. Do not touch it; tell an adult.' },
];

/** The brief's five quick-assessment questions. */
export const QUIZ: readonly Question[] = [
  { question: 'What is electric current?',
    options: ['The flow of electric charge through a conducting path', 'Light travelling inside a wire', 'The plastic covering on a wire'],
    correct: 0, hint: 'Think of the beads moving around the loop.' },
  { question: 'What must be true for a bulb to light in the simple circuit?',
    options: ['The wires must be red', 'There must be a complete path through the bulb and back to the battery', 'The switch must be open'],
    correct: 1, hint: 'Remember the board: what happened when the path had a gap?' },
  { question: 'Which list names two conductors and two insulators?',
    options: ['Conductors: rubber, glass. Insulators: copper, steel', 'Conductors: wood, plastic. Insulators: aluminium, copper',
      'Conductors: copper, steel. Insulators: rubber, plastic'],
    correct: 2, hint: 'Which samples lit the bulb in the tester?' },
  { question: 'A torch does not light. What could be wrong?',
    options: ['The cell is flat or a contact is loose', 'The torch is too heavy', 'The room is too bright'],
    correct: 0, hint: 'Think of the torch you fixed: what stopped the beads?' },
  { question: 'What should you do if you see a damaged cable?',
    options: ['Fix it with tape', 'Stay away and tell a trusted adult', 'Unplug it yourself'],
    correct: 1, hint: 'Damaged cables are for adults to deal with.' },
];

/** Evidence ids per stage (spec section 6). A stage is complete when all of them are recorded. */
export const STAGE_EVIDENCE: Record<ElectricSceneId, readonly string[]> = {
  current: ['current-observed', 'path-traced', 'complete-path-identified'],
  build: ['components-placed', 'circuit-closed-lit', 'circuit-opened-stopped'],
  materials: ['copper-tested', 'insulator-tested', 'two-more-tested', 'all-sorted-correctly'],
  torch: ['torch-cell-fixed', 'torch-contact-fixed', 'torch-bulb-fixed'],
  uses: ['all-exhibits-on', 'effects-matched'],
  safety: ['safety-choice-1', 'safety-choice-2', 'safety-choice-3', 'safety-choice-4'],
  quiz: ['quiz-complete'],
};

export interface ElectricState {
  readonly scene: ElectricSceneId;
  readonly current: { readonly on: boolean; readonly traced: number; readonly answered: boolean };
  readonly build: { readonly placed: readonly Part[]; readonly wires: readonly WireLink[]; readonly switchClosed: boolean };
  readonly materials: { readonly inSlot: Sample | null; readonly tested: readonly Sample[]; readonly sorted: readonly Sample[] };
  /** `misses` counts wrong parts tapped this round (two light the arrow on the faulty part). */
  readonly torch: { readonly round: 0 | 1 | 2; readonly phase: TorchPhase; readonly misses: number };
  readonly uses: { readonly on: readonly Exhibit[]; readonly everOn: readonly Exhibit[]; readonly matched: readonly Exhibit[] };
  /** `open` is the scenario card whose choices the HUD shows. */
  readonly safety: { readonly open: number; readonly answered: readonly boolean[] };
  readonly quiz: { readonly current: number; readonly complete: boolean };
  readonly wrongTries: number;
  readonly offerShowMe: boolean;
  /** Pixi's reply to the last action. */
  readonly feedback: string | null;
  readonly finished: boolean;
  readonly freeExplore: boolean;
  readonly evidence: readonly string[];
}

type StationKey = Exclude<keyof ElectricState, 'scene' | 'wrongTries' | 'offerShowMe' | 'feedback' | 'finished' | 'freeExplore' | 'evidence'>;

const INITIAL: { readonly [K in StationKey]: ElectricState[K] } = {
  current: { on: false, traced: 0, answered: false },
  build: {
    placed: [],
    wires: (['A', 'B', 'C'] as const).map(wire => ({ wire, ends: [null, null] as const })),
    switchClosed: false,
  },
  materials: { inSlot: 'copper', tested: [], sorted: [] },
  torch: { round: 0, phase: 'press', misses: 0 },
  uses: { on: [], everOn: [], matched: [] },
  safety: { open: 0, answered: [false, false, false, false] },
  quiz: { current: 0, complete: false },
};

export function createElectricState(): ElectricState {
  return {
    scene: 'current', ...INITIAL, wrongTries: 0, offerShowMe: false, feedback: null,
    finished: false, freeExplore: false, evidence: [],
  };
}

const add = <T>(list: readonly T[], item: T): readonly T[] => (list.includes(item) ? list : [...list, item]);
const remove = <T>(list: readonly T[], item: T): readonly T[] => list.filter(entry => entry !== item);

/** The fault of the torch on the bench now: this round's, until it is fixed. */
export function torchFault(state: ElectricState): TorchFault | null {
  const { round, phase } = state.torch;
  return phase === 'press' || phase === 'find' || phase === 'fix' ? TORCH_ROUNDS[round]! : null;
}

/** The torch's button is on (pressed and left on) while the child looks for the fault, and once it is lit. */
export function torchOn(state: ElectricState): boolean {
  const { phase } = state.torch;
  return phase === 'find' || phase === 'fix' || phase === 'lit';
}

export function stageComplete(state: ElectricState): boolean {
  return STAGE_EVIDENCE[state.scene].every(id => state.evidence.includes(id));
}

/** The live domain result for the current scene: what the beads, bulb and meter show. */
export function stationCircuit(state: ElectricState): CircuitResult {
  switch (state.scene) {
    case 'current': return evaluateBigLoop(state.current.on);
    case 'build': return evaluateBuild(state.build);
    case 'materials': return evaluateTester(state.materials.inSlot);
    case 'torch': return evaluateTorch(torchOn(state), torchFault(state));
    case 'uses': return evaluateBigLoop(state.uses.on.includes('magnet'));
    case 'safety':
    case 'quiz': return evaluateTester(null);
  }
}

const GAP_WORDS: Record<string, string> = {
  battery: 'Put the battery on the board.', switch: 'The path is broken at the switch.', bulb: 'Put the bulb on the board.',
  'battery+': 'Nothing is joined to the battery’s + post.', 'battery-': 'Nothing is joined to the battery’s − post.',
  switchA: 'One side of the switch is not joined.', switchB: 'One side of the switch is not joined.',
  bulbA: 'One side of the bulb is not joined.', bulbB: 'One side of the bulb is not joined.',
};

const SHORT_WORDS = 'That wire skips the bulb, so the battery gets hot and runs down. Send the path through the bulb.';

export function showMeScript(state: ElectricState): ElectricAction[] {
  switch (state.scene) {
    case 'current': {
      const c = state.current;
      return [
        ...(state.evidence.includes('current-observed') ? [] : c.on ? [{ type: 'toggle-big-cell' }, { type: 'toggle-big-cell' }] : [{ type: 'toggle-big-cell' }]),
        ...TRACE_ORDER.slice(c.traced).map(target => ({ type: 'trace', target })),
        { type: 'answer-complete-path', option: 0 },
      ] as ElectricAction[];
    }
    case 'build': {
      const b = state.build;
      return [
        ...(b.switchClosed ? [{ type: 'toggle-switch' }] : []),
        ...PARTS.filter(part => !b.placed.includes(part)).map(part => ({ type: 'place', part })),
        // Unhook every joined end first, so a half-built board cannot block the guide wiring.
        ...b.wires.flatMap(link => ([0, 1] as const)
          .filter(end => link.ends[end] !== null)
          .map(end => ({ type: 'connect', wire: link.wire, end, terminal: null }))),
        ...GUIDE_WIRING.flatMap(([wire, from, to]) => [
          { type: 'connect', wire, end: 0, terminal: from }, { type: 'connect', wire, end: 1, terminal: to },
        ]),
        { type: 'toggle-switch' }, { type: 'toggle-switch' },
      ] as ElectricAction[];
    }
    case 'materials':
      return [
        { type: 'test-sample', sample: null }, { type: 'test-sample', sample: 'copper' },
        { type: 'test-sample', sample: 'rubber' }, ...OTHER_TESTS.slice(0, 2).map(sample => ({ type: 'test-sample', sample })),
        ...SAMPLES.map(sample => ({ type: 'sort-sample', sample, tray: isConductor(sample) ? 'conductor' : 'insulator' })),
      ] as ElectricAction[];
    case 'torch': {
      const { round, phase } = state.torch;
      const steps: ElectricAction[] = [];
      for (let r = round; r < TORCH_ROUNDS.length; r += 1) {
        const all: ElectricAction[] = [
          { type: 'press-torch' }, { type: 'inspect-part', part: FAULT_PART[TORCH_ROUNDS[r]!] }, { type: 'fix-torch' },
          { type: 'press-torch' }, ...(r < TORCH_ROUNDS.length - 1 ? [{ type: 'next-torch' } as const] : []),
        ];
        steps.push(...(r === round ? all.slice(TORCH_STEP[phase]) : all));
      }
      return steps;
    }
    case 'uses':
      return [
        ...EXHIBITS.filter(exhibit => !state.uses.everOn.includes(exhibit)).map(exhibit => ({ type: 'toggle-exhibit', exhibit })),
        ...EXHIBITS.map(exhibit => ({ type: 'match-effect', exhibit, effect: EXHIBIT_EFFECT[exhibit] })),
      ] as ElectricAction[];
    case 'safety':
      return SAFETY_SCENARIOS.flatMap((s, scenario) =>
        state.safety.answered[scenario] ? [] : [{ type: 'safety-choice', scenario, option: s.correct }]) as ElectricAction[];
    case 'quiz':
      return [];
  }
}

export function reduceElectric(state: ElectricState, action: ElectricAction): ElectricState {
  /** Every handled action clears the reply and the wrong-try count; `wrong` puts them back. */
  const base: ElectricState = { ...state, feedback: null, wrongTries: 0, offerShowMe: false };
  const at = (scene: ElectricSceneId) => state.scene === scene;
  const wrong = (feedback: string): ElectricState => {
    const wrongTries = state.wrongTries + 1;
    return { ...state, feedback, wrongTries, offerShowMe: wrongTries >= 2 };
  };
  const prove = (next: ElectricState, ...ids: string[]): ElectricState =>
    ({ ...next, evidence: ids.reduce(add, next.evidence) });

  switch (action.type) {
    case 'continue': {
      const next = ELECTRIC_SCENES[ELECTRIC_SCENES.indexOf(state.scene) + 1];
      if (!next) return base;
      if (!stageComplete(state)) return { ...state, feedback: 'Try the activity first.' };
      return { ...base, scene: next };
    }
    case 'back':
      return { ...base, scene: ELECTRIC_SCENES[Math.max(0, ELECTRIC_SCENES.indexOf(state.scene) - 1)]! };
    case 'goto':
      return state.finished && ELECTRIC_SCENES.includes(action.scene) ? { ...base, scene: action.scene } : state;
    case 'reset-scene': {
      const key = state.scene;
      return { ...base, [key]: INITIAL[key], evidence: state.evidence.filter(id => !STAGE_EVIDENCE[key].includes(id)) } as ElectricState;
    }
    case 'show-me':
      return base;

    // Station 1: what is current?
    case 'toggle-big-cell': {
      if (!at('current')) return state;
      const on = !state.current.on;
      const next = { ...base, current: { ...state.current, on } };
      return on
        ? prove({ ...next, feedback: 'The path is complete, so the charge flows and the lamp glows.' }, 'current-observed')
        : { ...next, feedback: 'The path is open. Everything stops at once.' };
    }
    case 'trace': {
      if (!at('current')) return state;
      const expected = TRACE_ORDER[state.current.traced];
      if (!expected) return base;
      if (action.target !== expected) {
        return wrong(expected === 'lamp' ? 'Follow the wire from the cell to the lamp.' : 'Start at the cell.');
      }
      const traced = state.current.traced + 1;
      const next = { ...base, current: { ...state.current, traced } };
      return traced === TRACE_ORDER.length
        ? prove({ ...next, feedback: 'Cell, lamp and back to the cell: one complete loop.' }, 'path-traced')
        : next;
    }
    case 'answer-complete-path':
      if (!at('current')) return state;
      if (action.option !== 0) return wrong('Look for a gap in the path.');
      return prove({ ...base, current: { ...state.current, answered: true }, feedback: 'Yes. No gaps, so the charge can go all the way round.' },
        'complete-path-identified');

    // Station 2: build a circuit.
    case 'place': {
      if (!at('build') || state.build.placed.includes(action.part) || !PARTS.includes(action.part)) return state;
      return buildStep(state, base, { ...state.build, placed: [...state.build.placed, action.part] });
    }
    case 'connect': {
      if (!at('build')) return state;
      const link = state.build.wires.find(w => w.wire === action.wire);
      if (!link || (action.end !== 0 && action.end !== 1)) return state;
      if (action.terminal !== null) {
        if (!(action.terminal in TERMINAL_PART)) return state;
        if (!state.build.placed.includes(TERMINAL_PART[action.terminal])) return wrong(`Put the ${TERMINAL_PART[action.terminal]} on the board first.`);
        if (link.ends[action.end === 0 ? 1 : 0] === action.terminal) return wrong('Both ends of one wire cannot go on the same post.');
      }
      const ends: WireLink['ends'] = action.end === 0 ? [action.terminal, link.ends[1]] : [link.ends[0], action.terminal];
      const wires = state.build.wires.map(w => (w.wire === action.wire ? { wire: w.wire, ends } : w));
      return buildStep(state, base, { ...state.build, wires });
    }
    case 'toggle-switch': {
      if (!at('build') || !state.build.placed.includes('switch')) return state;
      return buildStep(state, base, { ...state.build, switchClosed: !state.build.switchClosed }, true);
    }

    // Station 3: conductors and insulators.
    case 'test-sample': {
      if (!at('materials')) return state;
      const m = state.materials;
      const sample = action.sample;
      if (sample !== null && !SAMPLES.includes(sample)) return state;
      if (sample === null) return { ...base, materials: { ...m, inSlot: null }, feedback: 'The tester is empty, so the path is open.' };
      const next = { ...base, materials: { ...m, inSlot: sample, tested: add(m.tested, sample) } };
      const ids = [
        ...(sample === 'copper' && m.inSlot !== 'copper' ? ['copper-tested'] : []),
        ...(sample === 'rubber' ? ['insulator-tested'] : []),
        ...(OTHER_TESTS.filter(s => next.materials.tested.includes(s)).length >= 2 ? ['two-more-tested'] : []),
      ];
      const feedback = isConductor(sample)
        ? `The bulb lights: ${sample} is a conductor.`
        : `The bulb stays dark: ${sample} is an insulator.`;
      return prove({ ...next, feedback }, ...ids);
    }
    case 'sort-sample': {
      if (!at('materials') || !SAMPLES.includes(action.sample)) return state;
      const right = isConductor(action.sample) ? 'conductor' : 'insulator';
      if (action.tray !== right) return wrong('Try it in the tester first.');
      // Copper starts in the tester: it must be tested (taken out, put back) before it can be sorted.
      if (action.sample === 'copper' && !state.evidence.includes('copper-tested')) {
        return { ...base, feedback: 'Test the copper first: take it out of the tester, then put it back.' };
      }
      const sorted = add(state.materials.sorted, action.sample);
      const inSlot = state.materials.inSlot === action.sample ? null : state.materials.inSlot;
      const next = { ...base, materials: { ...state.materials, inSlot, sorted } };
      return SAMPLES.every(s => sorted.includes(s))
        ? prove({ ...next, feedback: 'Every sample is in the right tray.' }, 'all-sorted-correctly')
        : next;
    }

    // Station 4: fix the torch.
    case 'press-torch': {
      if (!at('torch')) return state;
      const t = state.torch;
      if (t.phase === 'press') {
        return { ...base, torch: { ...t, phase: 'find' }, feedback: 'It stays dark. Which part stopped the current? Tap it.' };
      }
      if (t.phase !== 'retest') return state;
      const fault = TORCH_ROUNDS[t.round]!;
      return prove({ ...base, torch: { ...t, phase: 'lit' }, feedback: TORCH_DONE[fault] }, `torch-${fault}-fixed`);
    }
    case 'inspect-part': {
      if (!at('torch') || !TORCH_PARTS.includes(action.part)) return state;
      if (state.torch.phase === 'fix') return { ...state, feedback: 'You found the fault. Now fix it.' };
      if (state.torch.phase !== 'find') return state;
      const t = state.torch;
      const fault = TORCH_ROUNDS[t.round]!;
      if (action.part !== FAULT_PART[fault]) {
        // A flat cell stops every bead, so "where the beads stop" would mean nothing in round 1.
        const clue = fault === 'cell' ? 'No beads move at all: which part gives the push?' : 'Look where the beads stop.';
        return { ...wrong(`This part looks fine. ${clue}`), torch: { ...t, misses: t.misses + 1 } };
      }
      return { ...base, torch: { ...t, phase: 'fix' }, feedback: TORCH_FOUND[fault] };
    }
    case 'fix-torch':
      if (!at('torch') || state.torch.phase !== 'fix') return state;
      return { ...base, torch: { ...state.torch, phase: 'retest' }, feedback: 'Fixed. Press the button again.' };
    case 'next-torch': {
      const t = state.torch;
      if (!at('torch') || t.phase !== 'lit' || t.round >= TORCH_ROUNDS.length - 1) return state;
      return { ...base, torch: { round: (t.round + 1) as 1 | 2, phase: 'press', misses: 0 } };
    }

    // Station 5: electricity around us.
    case 'toggle-exhibit': {
      if (!at('uses') || !EXHIBITS.includes(action.exhibit)) return state;
      const u = state.uses;
      const switchingOn = !u.on.includes(action.exhibit);
      const everOn = add(u.everOn, action.exhibit);
      const next = { ...base, uses: { ...u, on: switchingOn ? add(u.on, action.exhibit) : remove(u.on, action.exhibit), everOn } };
      return EXHIBITS.every(e => everOn.includes(e)) ? prove(next, 'all-exhibits-on') : next;
    }
    case 'match-effect': {
      if (!at('uses') || !EXHIBITS.includes(action.exhibit)) return state;
      if (!state.uses.everOn.includes(action.exhibit)) return { ...base, feedback: 'Switch it on first and watch what it does.' };
      if (EXHIBIT_EFFECT[action.exhibit] !== action.effect) return wrong(`Watch the ${action.exhibit} again. What does the current make it do?`);
      const matched = add(state.uses.matched, action.exhibit);
      const next = { ...base, uses: { ...state.uses, matched } };
      return EXHIBITS.every(e => matched.includes(e)) ? prove(next, 'effects-matched') : next;
    }

    // Station 6: safety.
    case 'open-card':
      if (!at('safety') || !SAFETY_SCENARIOS[action.scenario]) return state;
      return { ...base, safety: { ...state.safety, open: action.scenario } };
    case 'safety-choice': {
      if (!at('safety')) return state;
      const scenario = SAFETY_SCENARIOS[action.scenario];
      if (!scenario) return state;
      if (action.option !== scenario.correct) return wrong(scenario.hint);
      const answered = state.safety.answered.map((done, i) => done || i === action.scenario);
      const open = answered.findIndex(done => !done);
      return prove({ ...base, safety: { open: open === -1 ? action.scenario : open, answered }, feedback: 'That is the safe choice.' },
        `safety-choice-${action.scenario + 1}`);
    }

    case 'answer': {
      if (!at('quiz') || state.quiz.complete) return state;
      const question = QUIZ[state.quiz.current]!;
      if (action.option !== question.correct) return wrong(question.hint);
      const current = state.quiz.current + 1;
      if (current < QUIZ.length) return { ...base, quiz: { current, complete: false } };
      return prove({ ...base, quiz: { current: QUIZ.length - 1, complete: true }, finished: true, freeExplore: true }, 'quiz-complete');
    }

    default:
      return state;
  }
}

/** Where showMeScript picks up inside a round's five steps (press, inspect, fix, press, next). */
const TORCH_STEP: Record<TorchPhase, number> = { press: 0, find: 1, fix: 2, retest: 3, lit: 4 };
const TORCH_FOUND: Record<TorchFault, string> = {
  cell: "Found it: the cell's gauge is empty.",
  contact: 'Found it: the strip is bent away and leaves a gap.',
  bulb: 'Found it: the thin wire in the bulb has snapped.',
};
/** Said when the fixed torch lights. */
export const TORCH_DONE: Record<TorchFault, string> = {
  cell: 'The fresh cell pushes the charge round, so the bulb lights.',
  contact: 'No gap now: the path is complete, so the bulb lights.',
  bulb: 'The new bulb completes the path, so it lights.',
};

/** One change on the station 2 board: record evidence from the domain result and say what happened. */
function buildStep(state: ElectricState, base: ElectricState, build: ElectricState['build'], toggled = false): ElectricState {
  const before = evaluateBuild(state.build);
  const after = evaluateBuild(build);
  let next: ElectricState = { ...base, build };
  const ids: string[] = [];
  if (PARTS.every(part => build.placed.includes(part))) ids.push('components-placed');
  if (after.status === 'closed' && after.bulbLit && build.switchClosed) ids.push('circuit-closed-lit');
  if (before.status === 'closed' && after.status === 'open' && state.evidence.includes('circuit-closed-lit')) {
    ids.push('circuit-opened-stopped');
  }
  if (after.status === 'short') next = { ...next, feedback: SHORT_WORDS };
  else if (after.status === 'closed' && before.status !== 'closed') next = { ...next, feedback: 'The path is complete, so the bulb lights.' };
  else if (before.status === 'closed') {
    next = { ...next, feedback: 'The path is broken, so the current stops everywhere at once. That is why the lab lamp would not light.' };
  } else if (toggled && build.switchClosed) {
    const wrongTries = state.wrongTries + 1;
    next = { ...next, feedback: GAP_WORDS[after.gapAt ?? ''] ?? 'The path still has a gap.', wrongTries, offerShowMe: wrongTries >= 2 };
  }
  return { ...next, evidence: ids.reduce(add, next.evidence) };
}

/**
 * Narration, two lines per scene: the scene opening and its done line. The station openings are the
 * brief's scene text, word for word, except station 4: Fix the torch replaced the brief's resistance scene.
 */
export const ELECTRIC_NARRATIONS: readonly string[] = [
  'Welcome to the electricity lab! Electric current is the flow of electric charge through a conducting path. In our simple circuit, the battery provides energy that helps charge move around the complete loop. When the circuit works, the lamp can glow.',
  'Charge flows from the battery, through the lamp and back again, around a complete loop. The glowing beads are only a way to picture the charge; you cannot see it inside a real wire. In metal wires, the tiny electrons actually drift the other way.',
  'A circuit needs a complete path. Connect one side of the battery to the lamp, and the other side back to the battery. Close the switch to complete the path. The lamp lights. Open the switch and the current stops.',
  'Close the switch and the path is complete, so the bulb lights. Open it and the current stops everywhere at once, just like the lab lamp with its broken path.',
  'Some materials let electric charge move through them easily. They are conductors, like copper and aluminium. Other materials resist the movement of charge and are insulators, like rubber and plastic. That is why wires have metal inside and insulating covering outside.',
  'Copper, aluminium and steel are conductors; plastic, rubber, dry wood and glass are insulators. Water and dirt can change how some materials behave, so keep electrical things dry and clean.',
  'This torch will not light. Press its button, watch where the glowing beads stop, then find the broken part and fix it.',
  'A torch needs a cell with push, a path with no gaps and a whole bulb. With all three, the path is complete and the bulb lights.',
  'Electric current is useful in many ways. It can produce light in a lamp, heat in a heater, movement in a fan and magnetic effects in an electromagnet. Electricity helps power many things we use every day.',
  'The lamp gave light, the fan moved, the kettle heated up and the electromagnet held the clips. Each one uses electric current in its own way.',
  'Electricity is useful, but it can be dangerous. Never touch sockets or exposed wires. Keep electrical equipment away from water. Do not use damaged cables. If you notice a problem, stay away and tell a trusted adult.',
  'Stay away from sockets, damaged cables and water near electricity. If something looks wrong, tell a trusted adult.',
  "Let's check what you found out. Choose the best answer.",
  'Well done, junior circuit investigator! You found the missing current, built a circuit, tested materials and learned how to stay safe.',
];

/** The narration line for a state: the scene opening, or its done line once the scene is complete. */
export function narrationFor(state: ElectricState): string {
  return ELECTRIC_NARRATIONS[ELECTRIC_SCENES.indexOf(state.scene) * 2 + (stageComplete(state) ? 1 : 0)]!;
}
