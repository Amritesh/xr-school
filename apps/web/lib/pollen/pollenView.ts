/** The chapter's words for the shared lesson layout. Pure, so the page and the headset always say the same. */
import type { LessonChoice, LessonLayout, LessonNote, LessonNotes } from '../lesson-layout/lessonLayout';
import type { LessonStep } from '../lesson/lessonRules';
import type { Act } from '../light-stops/parts';
import { evidenceWords, POLLEN_STAGES, POLLEN_STEPS, POLLEN_TITLES, pollenPrompt, RULES, type PollenState } from './pollenLesson';

/** The heading of each step. */
export const HEADINGS: Readonly<Record<string, string>> = {
  hello: 'Welcome', round: 'The growth cycle', plants: 'Look at two plants', today: 'What we will do', parts: 'Look at the flower', pollination: 'Watch the pollen', bee: 'Watch the bee', others: 'Who else carries pollen', kinds: 'Same or another plant', inside: 'Look inside', cycle: 'Watch it grow',
  plan: 'Your turn', carry: 'Be the bee', tube: 'Pull the tube down', grown: 'Look at the pumpkin', 'quiz-stigma': 'Question 1 of 3', 'quiz-kinds': 'Question 2 of 3', 'quiz-fruit': 'Question 3 of 3', remember: 'Remember this',
};

type Words = string | readonly [page: string, headset: string];
const brush = (to: string): Partial<Record<Act, Words>> => ({ take: ['Drag the brush into the ring', 'Pick up the brush'], bring: to, aim: 'Hold it there' });
/** What the pop-up says while something is to be done: take it, bring it, then what to look for. The scene names the things. */
export const DOING: Readonly<Record<string, Partial<Record<Act, Words>>>> = {
  'carry:take': brush('Touch the anther. Take pollen'), 'carry:dab': brush('Now touch the sticky stigma'),
  'tube:tip': { take: ['Drag the green tip down', 'Hold the green tip'], aim: 'Pull it down to the ring' },
};
/** What a small quiet line says beside a question. */
export const LOOKING: Readonly<Record<string, string>> = { 'quiz-stigma': 'Think of the sticky part', 'quiz-kinds': 'Same plant, or another?', 'quiz-fruit': 'Think of the pumpkin' };
/** What goes in "My notes" for each goal: what was tried, and what it showed. */
export const GOAL_NOTES: Readonly<Record<string, readonly [tried: string, showed: string]>> = {
  'carry:dab': ['Pollen to stigma', 'Pollination'], 'tube:joined': ['Pollen and egg', 'Fertilisation'],
};
/** What each step by hand is to find out. The card asks this; only the pop-up says what to do. */
export const AIMS: Readonly<Record<string, string>> = { carry: 'Can you be the bee?', tube: 'Can the tube reach the egg?' };

export function pollenNotes(state: PollenState): LessonNotes | null {
  const now = RULES.current(state);
  const rows = POLLEN_STEPS[state.stage].flatMap((step): LessonNote[] => (step.kind !== 'do' ? [] : step.goals.flatMap(({ id }) => {
    const note = GOAL_NOTES[`${step.id}:${id}`];
    return note && (RULES.stepDone(state, step.id) || (step === now && state.reached.includes(id))) ? [{ label: note[0], values: [note[1]] }] : [];
  })));
  return rows.length > 0 ? { rows } : null;
}

function choicesOf(state: PollenState, paused: boolean): readonly LessonChoice[] {
  const step = RULES.current(state);
  if (!step) return [{ id: 'again', label: 'See the notes again' }];
  if (step.kind === 'watch') return RULES.playing(state) ? [{ id: 'pause', label: paused ? 'Play' : 'Pause' }] : [];
  if (step.kind === 'choice') {
    const answer = state.answers[step.id];
    return step.options.map(({ id, label }) => ({ id, label, disabled: state.settled, state: answer !== id ? undefined : id === step.correct ? 'good' : 'bad' }));
  }
  return step.buttons.map(({ id, label, short }) => {
    const done = state.reached.includes(id);
    return { id, label, short, state: done ? 'done' as const : undefined, disabled: state.settled || done };
  });
}

function quietWords(state: PollenState, paused: boolean): string {
  const step = RULES.current(state);
  if (!step) return 'Well done!';
  if (step.id === 'bee') return 'Never touch a real bee.';
  if (RULES.playing(state)) return paused ? 'Press Play to go on.' : 'Just look and listen.';
  return step.kind === 'watch' ? 'Look and listen. Then press Go on.' : step.kind === 'choice' ? 'Take your time.' : 'You can do it!';
}

export interface Doing { readonly step: string; readonly id: string; readonly act: Act; /** Which way to look for it, when it is out of view in a headset. */ readonly side?: 'left' | 'right' }
/** The pop-up: what to do this moment and how, or how to go on. There is never a moment without it. */
export function pollenGuide(state: PollenState, inVr: boolean, doing: Doing | null): { now: string; how?: string } {
  const step = RULES.current(state);
  if (!step) return { now: 'You were the bee today!', how: 'You finished the lesson' };
  if (state.settled) {
    const after = POLLEN_STEPS[state.stage][state.progress[state.stage] + 1];
    return { now: step.kind === 'choice' ? 'Yes! Press Go on' : 'You did it! Press Go on', how: after ? `Next: ${HEADINGS[after.id]}` : `Next: ${POLLEN_TITLES.notes}` };
  }
  const help = RULES.canShowMe(state) ? 'Stuck? Press Show me' : undefined;
  if (step.kind === 'watch') return { now: HEADINGS[step.id]!, how: RULES.playing(state) ? 'Just look and listen' : `Then press ${RULES.watchButton(state)}` };
  if (step.kind === 'choice') return state.misses > 0 ? { now: 'Not that one', how: help ?? 'Try another answer' } : { now: LOOKING[step.id]!, how: 'Then pick one' };
  const now = doing?.step === step.id ? doing : null;
  const words = now && DOING[`${step.id}:${now.id}`];
  const say = words?.[now!.act] ?? words?.take ?? HEADINGS[step.id]!;
  const count = step.goals.length > 1 ? `${state.reached.length + 1} of ${step.goals.length}. ` : '';
  const way = inVr && now?.side ? `Look to your ${now.side}`
    : !inVr ? 'Or use the buttons' : now?.act === 'take' ? 'Point at it, then squeeze' : 'Keep holding it';
  return { now: typeof say === 'string' ? say : say[inVr ? 1 : 0], how: help ?? count + way };
}
/** One dash for each step, so the child sees how much is left. */
const PARTS: Readonly<Record<LessonStep['kind'], string>> = { watch: 'Watch', do: 'You try', choice: 'Question' };
const TONES = { error: 'bad', success: 'good', info: 'info' } as const;

export function pollenView(state: PollenState, inVr = false, doing: Doing | null = null, paused = false): LessonLayout {
  const step = RULES.current(state);
  const ended = !step;
  const steps = POLLEN_STEPS[state.stage];
  const phases: readonly string[] = steps.map(({ kind }) => PARTS[kind]);
  const phase = step ? steps.indexOf(step) : phases.length;
  const instruction = pollenPrompt(state);
  return {
    chapter: 'Plant Pollination & Growth Cycle', tint: 'outdoors', unit: 'Part',
    stops: POLLEN_STAGES.map(stage => ({ title: POLLEN_TITLES[stage], done: RULES.isDone(state, stage), found: evidenceWords(POLLEN_STEPS[stage].flatMap(({ evidence }) => (evidence && state.evidence.includes(evidence) ? [evidence] : []))) })),
    stop: POLLEN_STAGES.indexOf(state.stage),
    question: ended ? 'You helped the plant!' : POLLEN_TITLES[state.stage], phases, phase,
    step: `${state.stage}:${step?.id ?? 'done'}`, kind: step?.kind ?? 'end',
    instruction, guide: pollenGuide(state, inVr, doing), turn: step ? HEADINGS[step.id]! : 'Lesson complete',
    guided: true, aim: step ? AIMS[step.id] : undefined,
    host: state.notice ? { words: state.notice.text, tone: TONES[state.notice.tone], said: true } : { words: quietWords(state, paused), tone: 'info', said: false },
    choices: choicesOf(state, paused),
    plays: !paused && RULES.playing(state) !== null,
    beat: step?.kind === 'watch' ? { now: state.beat, of: step.beats.length } : undefined,
    settled: state.settled, notes: pollenNotes(state),
    // The pop-up has the colour of the arrow and the ring, and names them, so they need no key.
    markers: [],
    back: state.stage !== 'intro' || state.progress.intro > 0,
    next: ended ? undefined : RULES.canShowMe(state) ? { label: 'Show me', on: true, help: true } : { label: RULES.watchButton(state) ?? 'Go on', on: RULES.watchButton(state) !== null },
  };
}
