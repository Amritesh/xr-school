/** The chapter's words for the shared lesson layout. Pure, so the page and the headset always say the same. */
import type { LessonChoice, LessonLayout, LessonNote, LessonNotes } from '../lesson-layout/lessonLayout';
import type { LessonStep } from '../lesson/lessonRules';
import type { Act } from '../light-stops/parts';
import { evidenceWords, RULES, SOLAR_STAGES, SOLAR_STEPS, SOLAR_TITLES, solarPrompt, VISITS, type SolarState } from './solarLesson';
import { SPACE, type PlanetId } from './solarSpace';

/** The heading of each step. */
export const HEADINGS: Readonly<Record<string, string>> = {
  hello: 'Welcome', family: 'The solar system', today: 'What we will do', near: 'The Sun and near planets', giants: 'The far planets', pull: 'What holds them?', paths: 'Watch Earth move', spin: 'Watch Earth spin', round: 'Watch Earth go around',
  plan: 'Your turn', send: 'Send Earth around', off: 'Turn gravity off', 'quiz-fall': 'Question 1 of 3', 'quiz-off': 'Question 2 of 3', 'quiz-year': 'Question 3 of 3', remember: 'Remember this',
};

type Words = string | readonly [page: string, headset: string];
const push = (to: string): Partial<Record<Act, Words>> => ({ take: [`Drag the handle to ${to}`, 'Hold the handle'], bring: `Pull it to ${to}. Then let go`, aim: 'Now watch Earth' });
/** What the pop-up says while something is to be done: take it, bring it, then what to look for. The scene names the things. */
export const DOING: Readonly<Record<string, Partial<Record<Act, Words>>>> = {
  'send:slow': push('Slow'), 'send:fast': push('Fast'), 'send:medium': push('Medium'),
  'off:switch': { take: ['Press the gravity switch', 'Touch the gravity switch'], aim: 'Now watch Earth' },
};
/** What a small quiet line says beside a question. */
export const LOOKING: Readonly<Record<string, string>> = { 'quiz-fall': 'Look at how Earth moves', 'quiz-off': 'Think of the switch', 'quiz-year': 'Look at Earth go around' };
/** What goes in "My notes" for each goal: what was tried, and what it showed. */
export const GOAL_NOTES: Readonly<Record<string, readonly [tried: string, showed: string]>> = {
  'send:slow': ['Slow push', 'Falls in'], 'send:fast': ['Fast push', 'Flies away'], 'send:medium': ['Medium push', 'Orbit'], 'off:straight': ['No gravity', 'Goes straight'],
};
/** What each step by hand is to find out. The card asks this; only the pop-up says what to do. */
export const AIMS: Readonly<Record<string, string>> = { send: 'Which speed makes an orbit?', off: 'What if there is no gravity?' };
/** Always true, and said once in the first minute too. */
export const MODEL_NOTE = 'A model: not real size or distance.';

export function solarNotes(state: SolarState): LessonNotes | null {
  const now = RULES.current(state);
  const rows = SOLAR_STEPS[state.stage].flatMap((step): LessonNote[] => (step.kind !== 'do' ? [] : step.goals.flatMap(({ id }) => {
    const note = GOAL_NOTES[`${step.id}:${id}`];
    return note && (RULES.stepDone(state, step.id) || (step === now && state.reached.includes(id))) ? [{ label: note[0], values: [note[1]] }] : [];
  })));
  return rows.length > 0 ? { rows } : null;
}

function choicesOf(state: SolarState, paused: boolean, visits: number): readonly LessonChoice[] {
  const step = RULES.current(state);
  if (!step) {
    const next = VISITS[visits % VISITS.length]!;
    return [{ id: 'fly', label: next === 'sun' ? 'Fly to the Sun' : `Fly to ${SPACE[next as PlanetId].name}` }, { id: 'again', label: 'See the notes again' }];
  }
  if (step.kind === 'watch') return RULES.playing(state) ? [{ id: 'pause', label: paused ? 'Play' : 'Pause' }] : [];
  if (step.kind === 'choice') {
    const answer = state.answers[step.id];
    return step.options.map(({ id, label }) => ({ id, label, disabled: state.settled, state: answer !== id ? undefined : id === step.correct ? 'good' : 'bad' }));
  }
  return step.buttons.map(({ id, label, short }) => {
    const done = state.reached.includes(id) || state.settled;
    return { id, label, short, state: done ? 'done' as const : undefined, disabled: done };
  });
}

function quietWords(state: SolarState): string {
  const step = RULES.current(state);
  if (!step) return 'Well done!';
  return step.kind === 'choice' ? 'Take your time.' : step.kind === 'do' ? 'You can do it!' : MODEL_NOTE;
}

export interface Doing { readonly step: string; readonly id: string; readonly act: Act; /** Which way to look for it, when it is out of view in a headset. */ readonly side?: 'left' | 'right' }
/** The pop-up: what to do this moment and how, or how to go on. There is never a moment without it. */
export function solarGuide(state: SolarState, inVr: boolean, doing: Doing | null): { now: string; how?: string } {
  const step = RULES.current(state);
  if (!step) return { now: 'You put Earth in orbit!', how: 'Now fly to any world' };
  if (state.settled) {
    const after = SOLAR_STEPS[state.stage][state.progress[state.stage] + 1];
    return { now: step.kind === 'choice' ? 'Yes! Press Go on' : 'You did it! Press Go on', how: after ? `Next: ${HEADINGS[after.id]}` : `Next: ${SOLAR_TITLES.notes}` };
  }
  const help = RULES.canShowMe(state) ? 'Stuck? Press Show me' : undefined;
  if (step.kind === 'watch') return { now: HEADINGS[step.id]!, how: RULES.playing(state) ? 'Just look and listen' : `Then press ${RULES.watchButton(state)}` };
  if (step.kind === 'choice') return state.misses > 0 ? { now: 'Not that one', how: help ?? 'Try another answer' } : { now: LOOKING[step.id]!, how: 'Then pick one' };
  const now = doing?.step === step.id ? doing : null;
  const words = now && DOING[`${step.id}:${now.id}`];
  const say = words?.[now!.act] ?? words?.take ?? HEADINGS[step.id]!;
  const count = step.goals.length > 1 ? `${state.reached.length + 1} of ${step.goals.length}. ` : '';
  const way = inVr && now?.side ? `Look to your ${now.side}` : now?.act === 'aim' ? 'See where it goes' : !inVr ? 'Or use the buttons' : now?.act === 'take' ? 'Reach out, then squeeze' : 'Keep holding it';
  return { now: typeof say === 'string' ? say : say[inVr ? 1 : 0], how: help ?? count + way };
}
/** One dash for each step, so the child sees how much is left. */
const PARTS: Readonly<Record<LessonStep['kind'], string>> = { watch: 'Watch', do: 'You try', choice: 'Question' };
const TONES = { error: 'bad', success: 'good', info: 'info' } as const;

export function solarView(state: SolarState, inVr = false, doing: Doing | null = null, paused = false, visits = 0): LessonLayout {
  const step = RULES.current(state);
  const ended = !step;
  const steps = SOLAR_STEPS[state.stage];
  const phases: readonly string[] = steps.map(({ kind }) => PARTS[kind]);
  return {
    chapter: 'Solar System: Gravity’s Orchestra', tint: 'space', unit: 'Part',
    stops: SOLAR_STAGES.map(stage => ({ title: SOLAR_TITLES[stage], done: RULES.isDone(state, stage), found: evidenceWords(SOLAR_STEPS[stage].flatMap(({ evidence }) => (evidence && state.evidence.includes(evidence) ? [evidence] : []))) })),
    stop: SOLAR_STAGES.indexOf(state.stage),
    question: ended ? 'You did it!' : SOLAR_TITLES[state.stage], phases, phase: step ? steps.indexOf(step) : phases.length,
    step: `${state.stage}:${step?.id ?? 'done'}`, kind: step?.kind ?? 'end',
    instruction: solarPrompt(state), guide: solarGuide(state, inVr, doing), turn: step ? HEADINGS[step.id]! : 'Lesson complete',
    guided: true, aim: step ? AIMS[step.id] : undefined,
    host: state.notice ? { words: state.notice.text, tone: TONES[state.notice.tone], said: true } : { words: quietWords(state), tone: 'info', said: false },
    choices: choicesOf(state, paused, visits),
    plays: !paused && RULES.playing(state) !== null,
    beat: step?.kind === 'watch' ? { now: state.beat, of: step.beats.length } : undefined,
    settled: state.settled, notes: solarNotes(state),
    markers: [],
    back: state.stage !== 'intro' || state.progress.intro > 0,
    next: ended ? undefined : RULES.canShowMe(state) ? { label: 'Show me', on: true, help: true } : { label: RULES.watchButton(state) ?? 'Go on', on: RULES.watchButton(state) !== null },
  };
}
