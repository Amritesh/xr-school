/** The chapter's words for the shared lesson layout. Pure, so the page and the headset always say the same. */
import type { LessonChoice, LessonLayout, LessonNote, LessonNotes } from '../lesson-layout/lessonLayout';
import type { LessonStep } from '../lesson/lessonRules';
import type { Act } from '../light-stops/parts';
import { evidenceWords, FLOAT_STAGES, FLOAT_STEPS, FLOAT_TITLES, floatPrompt, isTested, playingNow, RULES, TESTED, type FloatState, type Guesses } from './floatLesson';

/** The heading of each step. */
export const HEADINGS: Readonly<Record<string, string>> = {
  hello: 'Welcome', two: 'Float and sink', heavy: 'Do heavy things sink?', today: 'What we will do', wood: 'Wood and water', iron: 'Iron and water', push: 'Water pushes up', air: 'Air inside the bowl',
  plan: 'Your turn', melon: 'The watermelon', bangle: 'The glass bangle', pencil: 'The pencil', brick: 'The brick', ball: 'A ball of clay', clay: 'Make a clay boat',
  'quiz-heavy': 'Question 1 of 3', 'quiz-boat': 'Question 2 of 3', 'quiz-key': 'Question 3 of 3', remember: 'Remember this',
};

type Words = string | readonly [page: string, headset: string];
const carry = (thing: string): Partial<Record<Act, Words>> => ({ take: [`Drag the ${thing} to the water`, `Pick up the ${thing}`], bring: 'Let it go over the water', aim: 'Now watch it' });
/** What the pop-up says while something is to be done: take it, bring it, then what to look for. */
export const DOING: Readonly<Record<string, Partial<Record<Act, Words>>>> = {
  'melon:drop': carry('watermelon'), 'bangle:drop': carry('bangle'), 'pencil:drop': carry('pencil'), 'brick:drop': carry('brick'), 'clay:drop': carry('boat'),
  'clay:press': { take: ['Press the middle of the clay', 'Press the clay with your hand'], aim: 'Look, it is changing' },
};
/** What a small quiet line says beside a question. */
export const LOOKING: Readonly<Record<string, string>> = { 'quiz-heavy': 'Look at the things in the water', 'quiz-boat': 'Look at the clay boat', 'quiz-key': 'Look at the key on the table' };
/** What goes in "My notes" for each thing that was tested, and what it showed. */
export const GOAL_NOTES: Readonly<Record<string, readonly [tried: string, showed: string]>> = {
  melon: ['Watermelon (heavy)', 'Floats'], bangle: ['Bangle (light)', 'Sinks'], pencil: ['Pencil (light)', 'Floats'], brick: ['Brick (heavy)', 'Sinks'], clay: ['Clay boat', 'Floats'],
};
/** What each step by hand is to find out. The card asks this; only the pop-up says what to do. */
export const AIMS: Readonly<Record<string, string>> = {
  melon: 'Will it float or sink?', bangle: 'Will it float or sink?', pencil: 'Will it float or sink?', brick: 'Will it float or sink?', clay: 'Can the same clay float?',
};

export function floatNotes(state: FloatState): LessonNotes | null {
  if (state.stage !== 'activity') return null;
  const now = RULES.current(state);
  const rows = FLOAT_STEPS.activity.flatMap((step): LessonNote[] => {
    const note = GOAL_NOTES[step.id];
    return note && (RULES.stepDone(state, step.id) || (step === now && state.settled)) ? [{ label: note[0], values: [note[1]] }] : [];
  });
  return rows.length > 0 ? { rows } : null;
}

function choicesOf(state: FloatState, paused: boolean, guesses: Guesses): readonly LessonChoice[] {
  const step = RULES.current(state);
  if (!step) return [{ id: 'again', label: 'See the notes again' }];
  if (step.kind === 'watch') return playingNow(state) ? [{ id: 'pause', label: paused ? 'Play' : 'Pause' }] : [];
  if (step.kind === 'choice') {
    const answer = state.answers[step.id];
    return step.options.map(({ id, label }) => ({ id, label, disabled: state.settled, state: answer !== id ? undefined : id === step.correct ? 'good' : 'bad' }));
  }
  const first = state.reached.length === 0 && !state.settled;
  if (isTested(step.id)) {
    const guess = guesses[step.id];
    // The guess stays on show beside what really happened. It is never marked wrong.
    if (first) return [{ id: 'float', label: 'Float' }, { id: 'sink', label: 'Sink' }];
    if (!state.settled) return [{ id: 'drop', label: 'Drop it' }];
    return (['float', 'sink'] as const).map(id => ({ id, label: id === 'float' ? 'Float' : 'Sink', disabled: true, note: guess === id ? 'Your guess' : undefined, state: TESTED[step.id as keyof typeof TESTED] === id ? 'good' as const : undefined }));
  }
  return state.settled ? [] : [first ? { id: 'press', label: 'Press' } : { id: 'drop', label: 'Put on water' }];
}

function quietWords(state: FloatState): string {
  const step = RULES.current(state);
  if (!step) return 'Well done!';
  return step.kind === 'choice' ? 'Take your time.' : step.kind === 'do' ? 'Any guess is a good guess.' : 'Look and listen.';
}

export interface Doing { readonly step: string; readonly id: string; readonly act: Act; /** Which way to look for it, when it is out of view in a headset. */ readonly side?: 'left' | 'right' }
/** The pop-up: what to do this moment and how, or how to go on. There is never a moment without it. */
export function floatGuide(state: FloatState, inVr: boolean, doing: Doing | null, guesses: Guesses = {}): { now: string; how?: string } {
  const step = RULES.current(state);
  if (!step) return { now: 'You finished the lesson!', how: 'Try it at home in a bucket' };
  if (state.settled) {
    const after = FLOAT_STEPS[state.stage][state.progress[state.stage] + 1];
    return { now: step.kind === 'choice' ? 'Yes!' : isTested(step.id) ? `${TESTED[step.id] === 'float' ? 'It floats!' : 'It sinks!'}${guesses[step.id] ? ` Your guess: ${guesses[step.id]}` : ''}` : 'Your boat floats!', how: `Next: ${after ? HEADINGS[after.id] : FLOAT_TITLES.notes}` };
  }
  const help = RULES.canShowMe(state) ? 'Stuck? Press Show me' : undefined;
  if (step.kind === 'watch') return { now: HEADINGS[step.id]!, how: 'Just look and listen' };
  if (step.kind === 'choice') return state.misses > 0 ? { now: 'Not that one', how: help ?? 'Try the other answer' } : { now: LOOKING[step.id]!, how: 'Then pick one' };
  if (isTested(step.id) && state.reached.length === 0) return { now: 'Will it float or sink?', how: 'Press your guess' };
  const now = doing?.step === step.id ? doing : null;
  const words = now && DOING[`${step.id}:${now.id}`];
  const say = words?.[now!.act] ?? words?.take ?? HEADINGS[step.id]!;
  const way = inVr && now?.side ? `Look to your ${now.side}` : now?.act === 'aim' ? 'What does it do?' : !inVr ? 'Or use the button' : now?.act === 'bring' ? 'Open your hand' : now?.id === 'press' ? 'Squeeze to press' : 'Reach out, then squeeze';
  return { now: typeof say === 'string' ? say : say[inVr ? 1 : 0], how: help ?? way };
}
/** One dash for each step, so the child sees how much is left. */
const PARTS: Readonly<Record<LessonStep['kind'], string>> = { watch: 'Watch', do: 'You try', choice: 'Quiz' };
const TONES = { error: 'bad', success: 'good', info: 'info' } as const;

export function floatView(state: FloatState, inVr = false, doing: Doing | null = null, paused = false, guesses: Guesses = {}): LessonLayout {
  const step = RULES.current(state);
  const ended = !step;
  const steps = FLOAT_STEPS[state.stage];
  const phases: readonly string[] = steps.map(({ kind }) => PARTS[kind]);
  const guessing = step?.kind === 'do' && isTested(step.id) && state.reached.length === 0 && !state.settled;
  return {
    chapter: 'What Floats, What Sinks?', tint: 'outdoors', unit: 'Part',
    stops: FLOAT_STAGES.map(stage => ({ title: FLOAT_TITLES[stage], done: RULES.isDone(state, stage), found: evidenceWords(FLOAT_STEPS[stage].flatMap(({ evidence }) => (evidence && state.evidence.includes(evidence) ? [evidence] : []))) })),
    stop: FLOAT_STAGES.indexOf(state.stage),
    question: ended ? 'You did it!' : FLOAT_TITLES[state.stage], phases, phase: step ? steps.indexOf(step) : phases.length,
    step: `${state.stage}:${step?.id ?? 'done'}`, kind: step?.kind ?? 'end',
    instruction: floatPrompt(state), guide: floatGuide(state, inVr, doing, guesses), turn: step ? HEADINGS[step.id]! : 'Lesson complete',
    guided: true, aim: step ? AIMS[step.id] : undefined, pressInVr: guessing,
    host: state.notice ? { words: state.notice.text, tone: TONES[state.notice.tone], said: true } : { words: quietWords(state), tone: 'info', said: false },
    choices: choicesOf(state, paused, guesses),
    plays: step?.kind === 'watch' && !paused && playingNow(state) !== null,
    beat: step?.kind === 'watch' ? { now: state.beat, of: step.beats.length } : undefined,
    settled: state.settled, notes: floatNotes(state),
    markers: [],
    back: state.stage !== 'intro' || state.progress.intro > 0,
    next: ended ? undefined : RULES.canShowMe(state) ? { label: 'Show me', on: true, help: true } : { label: RULES.watchButton(state) ?? 'Go on', on: RULES.watchButton(state) !== null },
  };
}
