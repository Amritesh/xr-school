/** The Light chapter's words for the shared lesson layout. Pure, so the page and the headset always say the same. */
import type { LessonChoice, LessonLayout, LessonMarker, LessonNote, LessonNotes } from './lesson-layout/lessonLayout';
import { lakeReadings } from './light-stops/lakeView';
import {
  canContinue, canShowMe, currentStep, evidenceWords, isDone, isMastered, LIGHT_GUIDES, LIGHT_STAGES, LIGHT_STEPS, LIGHT_TITLES, lightPrompt, PHASES, stepDone,
  watchButton, type LightState,
} from './lightLesson';
import type { Act } from './light-stops/parts';
import { ANGLE_IN, ANGLE_OUT } from './optics/worldTag';

/** The heading over the buttons, for each step. */
export const HEADINGS: Readonly<Record<string, string>> = {
  'touch-word': 'Look at the word',
  'cast-shadows': 'Hold it in the sunbeam',
  'compare-shadows': 'Compare the shadows',
  'why-shadow': 'Why is there a shadow?',
  'light-flower': 'Turn the mirror',
  'explore-float': 'Move the float',
  'notice-angles': 'What do you notice?',
  'follow-light': 'How does the light go?',
  'reach-pixi': 'Move the float',
  'reach-low-pixi': 'Move the float',
  'use-flat': 'Hang it, then turn',
  'use-curved': 'Hang the other one',
  'notice-size': 'What changed?',
  'why-wide': 'Why does it show more?',
  'cross-or-wait': 'Is it safe?',
  'aim-scooter-mirror': 'Turn the mirror',
  'pick-board': 'Hold up a board',
  'why-swapped': 'Why does it turn round?',
  'use-swap': 'Which hand?',
  'aim-dish': 'Swing the dish',
  'find-focus': 'Move the card',
  'why-focus': 'Why do the rays meet?',
  'boil-kettle': 'Place the kettle',
  'both-sides': 'Turn the ladle',
  'drop-near': 'Look at the ant',
  'drop-far': 'Look at Pixi',
  'thin-lens': 'Try the thin glass',
  'why-flip': 'Why is Pixi upside down?',
  'choose-lens': 'Which lens helps?',
  'spray-side': 'Spray the water',
  'paint-bow': 'Turn, then spray',
  'why-colours': 'Where are colours from?',
  'mix-colours': 'Spin the wheel',
  'lamp-far': 'Choose a tool',
  'lamp-hot': 'Choose a tool',
  'lamp-colour': 'Choose a tool',
};

type Words = string | readonly [page: string, headset: string];
/** What the pop-up says while something is to be done: take it, bring it, then what to look for. A chapter's things are named by the scene. */
export const DOING: Readonly<Record<string, Partial<Record<Act, Words>>>> = {
  'cast-shadows:clear': { take: ['Drag the clear sheet into the ring', 'Pick up the clear sheet'], bring: 'Hold it in the ring', aim: 'Look at the shadow on the board' },
  'cast-shadows:leaf': { take: ['Drag the leaf into the ring', 'Now pick up the leaf'], bring: 'Hold it in the ring', aim: 'Look at the shadow on the board' },
  'cast-shadows:umbrella': { take: ['Drag the umbrella into the ring', 'Now pick up the umbrella'], bring: 'Hold it in the ring', aim: 'Look at the shadow on the board' },
  'light-flower:mirror': { take: ['Drag from the mirror to the flower', 'Pick up the mirror'], bring: 'Hold it in the ring', aim: ['Drag the light onto the flower', 'Turn your wrist. Aim at the flower'] },
  'explore-float:ring': { take: ['Drag the float to the yellow ring', 'Pick up the fishing rod'], bring: ['Bring it to the yellow ring', 'Point the rod at the yellow ring'], aim: 'Hold it there' },
  'reach-pixi:float': { take: ['Drag the orange float', 'Pick up the fishing rod'], aim: 'Move it until light reaches Pixi' },
  'reach-low-pixi:float': { take: ['Drag the orange float', 'Pick up the fishing rod'], aim: 'Move it until light reaches Pixi' },
  'use-flat:flat': { take: ['Drag the flat mirror to the hook', 'Pick up the flat mirror'], bring: 'Hang it on the orange hook', aim: 'Look up at the pole' },
  'use-flat:wheel': { take: ['Drag the orange wheel round', 'Hold the orange wheel'], aim: 'Turn slowly. Look in the mirror' },
  'use-curved:curved': { take: ['Drag the bulging mirror to the hook', 'Pick up the bulging mirror'], bring: 'Hang it on the orange hook', aim: 'Look up at the pole' },
  'touch-word:word': { take: ['Tap the strange word', 'Point at the word and squeeze'], aim: 'Look at the word' },
  'aim-scooter-mirror:mirror': { take: ['Drag the mirror to tilt it', 'Hold the scooter mirror'], aim: 'Tilt it until you can read the word' },
  'pick-board:board': { take: ['Drag a board into the ring', 'Pick up a board'], bring: 'Hold it in the ring', aim: 'Read it in the mirror' },
  'aim-dish:dish': { take: ['Drag the orange handle', 'Hold the orange handle'], aim: 'Swing it until all the rays meet' },
  'find-focus:card': { take: ['Drag the card into the ring', 'Pick up the card'], bring: 'Hold it in the ring', aim: 'Move it to make the spot smaller' },
  'boil-kettle:kettle': { take: ['Drag the kettle to the hottest place', 'Pick up the kettle'], aim: 'Put it where all the rays meet' },
  'both-sides:ladle': { take: ['Drag the ladle into the ring', 'Pick up the ladle'], bring: 'Hold it in the ring', aim: 'Look for Pixi in it' },
  'both-sides:other-side': { take: ['Drag the ladle again to turn it', 'Pick up the ladle again'], bring: 'Hold it in the ring', aim: ['Now look at the other side', 'Twist your wrist to turn it over'] },
  'drop-near:drop': { take: ['Drag the drop over the ant', 'Pick up the drop'], bring: 'Hold it in the ring', aim: 'Look at the ant through it' },
  'drop-far:drop': { take: ['Drag the drop up to Pixi', 'Pick up the drop'], bring: 'Hold it in the ring', aim: 'Look at Pixi through it' },
  'thin-lens:thin': { take: ['Drag the thin glass up to Pixi', 'Pick up the thin glass'], bring: 'Hold it in the ring', aim: 'Look at Pixi through it' },
  'spray-side:bottle': { take: ['Press on the bottle to spray', 'Pick up the bottle'], aim: ['Keep spraying', 'Squeeze the trigger to spray'] },
  'paint-bow:turn': { take: ['Turn until your shadow is ahead', 'Turn until you see your shadow'], aim: ['Turn until your shadow is ahead', 'Turn until you see your shadow'] },
  'paint-bow:bottle': { take: ['Drag the bottle in a big arch', 'Pick up the bottle'], aim: 'Spray a big arch over your shadow' },
  'mix-colours:wheel': { take: ['Drag the handle round and round', 'Hold the handle on the wheel'], aim: 'Spin it faster and faster' },
  'lamp-far:tool': { take: ['Drag one tool into the ring', 'Pick up one tool'], bring: 'Hold it in the ring', aim: 'Aim the light at lamp 1' },
  'lamp-hot:tool': { take: ['Drag one tool into the ring', 'Pick up one tool'], bring: 'Hold it in the ring', aim: 'Bring the bright point to the candle' },
  'lamp-colour:tool': { take: ['Drag one tool into the ring', 'Pick up one tool'], bring: 'Hold it in the ring', aim: 'Send the colours to lamp 3' },
  ...Object.fromEntries(['lamp-far', 'lamp-hot', 'lamp-colour'].map(id => [`${id}:other`, { take: 'Not this one. Try another tool', aim: 'Not this one. Try another tool' }])),
};
/** What the pop-up says for a reason or a question. */
export const LOOKING: Readonly<Record<string, string>> = {
  'compare-shadows': 'Which one let a little light pass?',
  'why-shadow': 'Watch the light rays',
  'notice-angles': 'Are the two angles the same?',
  'follow-light': 'Follow one ray of light',
  'notice-size': 'What changed in the bulging mirror?',
  'why-wide': 'See the bend from above',
  'cross-or-wait': 'Look in the mirror. Is it safe?',
  'why-swapped': 'Watch the red and blue rays',
  'use-swap': 'Which hand does your reflection lift?',
  'why-focus': 'Watch the rays',
  'why-flip': 'Watch the light bend',
  'choose-lens': 'Which lens makes letters bigger?',
  'why-colours': 'Look inside one drop',
};

/** What goes in "My notes" for each goal: what was tried, and what it showed. */
export const GOAL_NOTES: Readonly<Record<string, readonly [tried: string, showed: string]>> = {
  'cast-shadows:clear': ['Clear sheet', 'Almost no shadow'], 'cast-shadows:leaf': ['Leaf', 'Dim and green'], 'cast-shadows:umbrella': ['Umbrella', 'Dark shadow'],
  'light-flower:lit': ['Mirror', 'Sends light on'],
  'use-flat:seen': ['Flat mirror', 'A little of the road'], 'use-curved:hung': ['Bulging mirror', 'The bus and a lot of road'],
  'touch-word:touched': ['Word, by eye', 'Backwards'], 'aim-scooter-mirror:read': ['Word, in mirror', 'Reads correctly'], 'pick-board:right-board': ['Board 3', 'Reads SCHOOL'],
  'aim-dish:gathered': ['Dish faces the sun', 'All rays meet'], 'find-focus:smallest': ['Where rays meet', 'Tiny, hot spot'], 'boil-kettle:boiled': ['Kettle at the focus', 'It boils'],
  'both-sides:inside': ['Ladle, inside', 'Upside down'], 'both-sides:outside': ['Ladle, outside', 'Small, upright'],
  'drop-near:big': ['Drop, near ant', 'Bigger, upright'], 'drop-far:flipped': ['Drop, far Pixi', 'Upside down'], 'thin-lens:small': ['Thin glass, Pixi', 'Small, upright'],
  'spray-side:mist': ['Sun at my side', 'White mist'], 'paint-bow:bow': ['Sun behind me', 'A rainbow'], 'mix-colours:mixed': ['Colours mixed', 'Nearly white'],
  'lamp-far:lit': ['Lamp\u00a01', 'Flat mirror'], 'lamp-hot:lit': ['Lamp\u00a02', 'Concave mirror'], 'lamp-colour:lit': ['Lamp\u00a03', 'Water drop'],
};

/** Questions about My notes, short enough to stand after the notes on the bar. */
const COMPARES: Readonly<Record<string, string>> = {
  'compare-shadows': 'Which one let only a little light pass?', 'notice-angles': 'What do you notice?', 'notice-size': 'What changed?',
};
/** Steps with a place to bring something to, and so a dashed ring. */
const BRINGS = new Set(Object.entries(DOING).flatMap(([key, { bring }]) => (bring ? [key.split(':')[0]!] : [])));
const ARROW: LessonMarker = { shape: 'arrow', colour: '#FFC300', label: 'Use this next' };
const RING: LessonMarker = { shape: 'ring', colour: '#FFC300', label: 'Bring it here' };
const RAY: LessonMarker = { shape: 'ray', colour: '#FFC300', label: 'Light ray' };

/** Two angles for every bounce, side by side, so the rule can be seen. Everywhere else, one short finding a line. */
export function lightNotes(state: LightState): LessonNotes | null {
  const angles = lakeReadings(state);
  if (angles.length > 0) {
    if (!angles.some(({ angleIn }) => angleIn !== undefined)) return null;
    return {
      columns: [{ name: 'In', colour: ANGLE_IN }, { name: 'Out', colour: ANGLE_OUT }],
      rows: angles.map(({ label, angleIn, angleOut, result }) => ({ label, values: angleIn === undefined ? [] : [`${angleIn}°`, `${angleOut}°`], detail: result })),
    };
  }
  const now = currentStep(state);
  const rows = LIGHT_STEPS[state.stage].flatMap((step): LessonNote[] => {
    if (step.kind !== 'do' || (step !== now && !stepDone(state, step.id))) return [];
    return step.goals.flatMap(({ id }): LessonNote[] => {
      const note = GOAL_NOTES[`${step.id}:${id}`];
      const found = step !== now || state.settled || state.reached.includes(id);
      // What is still to be tried shows as an empty line, once the first of several is in.
      return !note || (!found && step.goals.length < 3) ? [] : [{ label: note[0], values: found ? [note[1]] : [] }];
    });
  });
  return rows.some(({ values }) => values.length > 0) ? { rows } : null;
}

function choicesOf(state: LightState): readonly LessonChoice[] {
  const step = currentStep(state);
  if (!step) return [{ id: 'again', label: 'Play this stop again' }];
  if (step.kind === 'choice') {
    const answer = state.answers[step.id];
    return step.options.map(({ id, label }) => ({
      id, label, disabled: state.settled, state: answer !== id ? undefined : id === step.correct ? 'good' : 'bad',
    }));
  }
  if (step.kind === 'watch') return [];
  const pad = step.buttons.length === 4;
  return step.buttons.map(({ id, label, short }) => {
    const done = state.reached.includes(id) || (id === 'hang' && state.reached.includes('hung'));
    return {
      id, label, short: pad ? id[0]!.toUpperCase() + id.slice(1) : short, note: done ? GOAL_NOTES[`${step.id}:${id}`]?.[1] : undefined, state: done ? 'done' as const : undefined,
      disabled: state.settled || (id === 'hang' && done) || (step.id === 'use-flat' && id !== 'hang' && !state.reached.includes('hung')),
    };
  });
}

/** What Pixi says while nothing has happened yet. The pop-up already says what to do. */
function quietWords(state: LightState): string {
  const step = currentStep(state);
  if (!step) return 'Well done!';
  if (step.kind === 'watch') return 'Take your time. I will wait.';
  if (step.kind === 'choice') return 'Take your time and look.';
  return step.id === 'use-flat' ? 'Something is hiding round the bend!' : 'I am watching. You can do it!';
}

export interface Doing { readonly step: string; readonly id: string; readonly act: Act; /** Which way to look for it, when it is out of view in a headset. */ readonly side?: 'left' | 'right' }
/** The pop-up: what to do this moment and how, or how to go on. There is never a moment without it. */
export function lightGuide(state: LightState, inVr: boolean, doing: Doing | null): { now: string; how?: string } {
  const step = currentStep(state);
  if (!step) {
    const after = LIGHT_STAGES[LIGHT_STAGES.indexOf(state.stage) + 1];
    return after ? { now: 'Stop finished! Press Go on', how: `Next: ${LIGHT_TITLES[after]}` } : { now: 'You lit all three lamps!', how: 'You finished the whole lesson' };
  }
  if (state.settled) {
    const after = LIGHT_STEPS[state.stage][state.progress[state.stage] + 1];
    return { now: step.kind === 'choice' ? 'Yes! Press Go on' : 'You did it! Press Go on', how: after ? `Next: ${HEADINGS[after.id]}` : 'That was the last part of this stop' };
  }
  const help = canShowMe(state) ? 'Stuck? Press Show me' : undefined;
  if (step.kind === 'watch') return { now: LOOKING[step.id]!, how: `Then press ${watchButton(state)}` };
  if (step.kind === 'choice') return state.misses > 0 ? { now: 'Not that one. Look again', how: help ?? 'Then pick another answer' } : { now: LOOKING[step.id]!, how: 'Then pick one answer' };
  const now = doing?.step === step.id ? doing : null;
  const words = now && DOING[`${step.id}:${now.id}`];
  const say = words?.[now!.act] ?? words?.take ?? HEADINGS[step.id]!;
  const count = step.goals.length > 1 ? `${state.reached.length + 1} of ${step.goals.length}. ` : '';
  const way = now?.id === 'turn' ? (inVr ? 'Follow the arrow on the grass' : 'Use the turn buttons, or drag the view')
    : inVr && now?.side ? `Look to your ${now.side}`
    : inVr && now?.id === 'other' ? 'Let it go and take another'
    : !inVr ? (now?.id === 'float' || now?.id === 'ring' ? 'Pull it along the water, or use the buttons' : 'Or use the buttons') : now?.act === 'take' ? 'Reach out or point, then squeeze' : 'Keep holding it';
  return { now: typeof say === 'string' ? say : say[inVr ? 1 : 0], how: help ?? count + way };
}
/** The mission is three jobs, not five parts. */
const JOBS = ['Far lamp', 'Candle', 'Rainbow lamp'] as const;
const TONES = { error: 'bad', success: 'good', info: 'info' } as const;

export function lightView(state: LightState, inVr = false, doing: Doing | null = null): LessonLayout {
  const step = currentStep(state);
  const guide = LIGHT_GUIDES[state.stage];
  const ended = !step && state.stage === 'mission';
  const mission = state.stage === 'mission';
  const phases: readonly string[] = !mission ? PHASES.map(({ label }) => label) : JOBS;
  const phase = !step ? phases.length : mission ? LIGHT_STEPS.mission.indexOf(step) : PHASES.findIndex(({ id }) => id === step.phase);
  const turn = step ? HEADINGS[step.id]! : ended ? 'Lesson complete' : guide.next;
  const notes = lightNotes(state);
  const instruction = ended
    ? isMastered(state) ? 'You can block light, reflect it, gather it, bend it and split it into colours. All on your own!'
      : `You can block, reflect, gather, bend and split light. Pixi helped at ${state.helped.length === 1 ? 'one stop' : `${state.helped.length} stops`}. Play those again to do them all yourself.`
    : lightPrompt(state);
  const why = step?.kind === 'watch' && state.beat === 0 ? `${step.ask} ${instruction}` : undefined;
  // A small screen has no room for the heading, so the question comes with the first thing to do.
  const opening = step && !state.settled && LIGHT_STEPS[state.stage][0] === step ? `${guide.question} ${instruction}` : undefined;
  return {
    chapter: 'Light and Mirrors', tint: 'outdoors',
    stops: LIGHT_STAGES.map(stage => ({ title: LIGHT_TITLES[stage], done: isDone(state, stage), found: evidenceWords({ ...state, evidence: LIGHT_STEPS[stage].flatMap(({ evidence }) => (evidence && state.evidence.includes(evidence) ? evidence : [])) }) })),
    stop: LIGHT_STAGES.indexOf(state.stage),
    question: ended ? 'You lit all three lamps!' : guide.question, phases, phase,
    step: `${state.stage}:${step?.id ?? 'done'}`, kind: ended ? 'end' : step?.kind ?? 'done',
    instruction, barInstruction: why ?? opening, compare: step ? COMPARES[step.id] : undefined, guide: lightGuide(state, inVr, doing), turn,
    host: state.notice ? { words: state.notice.text, tone: TONES[state.notice.tone], said: true }
      : { words: quietWords(state), tone: 'info', said: false },
    choices: choicesOf(state), pad: step?.kind === 'do' && step.buttons.length === 4,
    beat: step?.kind === 'watch' ? { now: state.beat, of: step.beats.length } : undefined,
    settled: state.settled, notes,
    markers: step?.kind === 'do' ? [ARROW, ...(BRINGS.has(step.id) ? [RING] : []), RAY] : [],
    back: state.stage !== 'flower' || (step !== null && state.progress.flower > 0),
    next: ended ? undefined : canShowMe(state) ? { label: 'Show me', on: true, help: true } : { label: watchButton(state) ?? 'Go on', on: watchButton(state) !== null || canContinue(state) },
  };
}
