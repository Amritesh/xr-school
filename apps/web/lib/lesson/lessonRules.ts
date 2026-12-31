/**
 * The rules every lesson of this kind shares: what is accepted, and what comes next. Pixi shows and tells first (`watch`),
 * then the child does the same by hand (`do`), and one part leads straight into the next. A chapter gives its stops and steps; the scene reports what the child did.
 * Letting go of something is never a mistake; only an answer can be wrong.
 */
interface StepBase { readonly id: string; readonly evidence?: string }
export interface ChoiceStep extends StepBase {
  readonly kind: 'choice';
  readonly ask: string;
  readonly options: readonly { readonly id: string; readonly label: string; readonly reply: string }[];
  readonly correct: string;
}
/** Something to do by hand. Each goal is reached when it has really happened for a moment. */
export interface DoStep extends StepBase {
  readonly kind: 'do';
  readonly ask: string;
  /** The goals can only be reached in the order given. */
  readonly ordered?: boolean;
  readonly goals: readonly { readonly id: string; readonly label: string; readonly reply: string }[];
  /** For a screen or keyboard. `short` is what the button shows when the words above it say the rest. */
  readonly buttons: readonly { readonly id: string; readonly label: string; readonly short?: string }[];
  /** What to say about what is happening now. */
  readonly hints: Readonly<Record<string, string>>;
  readonly done: string;
}
/** Pixi explains: shown in the world one small part at a time. */
export interface WatchStep extends StepBase {
  readonly kind: 'watch';
  readonly beats: readonly string[];
  /** `step`: the parts follow by themselves and the child goes on at the end. `on`: it goes on to the next step too. Left out, the child presses for each part. */
  readonly plays?: 'step' | 'on';
  /** The shortest time for each part when it plays by itself, in seconds, so that its moving picture is seen to the end. */
  readonly holds?: readonly number[];
}
export type LessonStep = ChoiceStep | DoStep | WatchStep;

export interface LessonState<S extends string> {
  readonly stage: S;
  /** Steps finished in each part. */
  readonly progress: Readonly<Record<S, number>>;
  /** Goals reached in the step in hand, in order. */
  readonly reached: readonly string[];
  readonly answers: Readonly<Record<string, string>>;
  /** Which part of a "why" is being shown. */
  readonly beat: number;
  /** The step in hand is done, and its result stays in view until the child goes on. */
  readonly settled: boolean;
  readonly helpOffered: boolean;
  readonly misses: number;
  readonly performed: readonly string[];
  readonly evidence: readonly string[];
  /** Parts where "Show me" did a step. */
  readonly helped: readonly S[];
  readonly notice: { readonly text: string; readonly tone: 'error' | 'info' | 'success' } | null;
}
export type LessonAction =
  | { readonly type: 'choose'; readonly option: string }
  | { readonly type: 'reach'; readonly step: string; readonly goal: string }
  | { readonly type: 'hint'; readonly hint: string | null }
  | { readonly type: 'next-beat' | 'back' | 'play-again' | 'restart' | 'offer-help' | 'show-me' };

const once = <T,>(list: readonly T[], item: T | undefined): readonly T[] => (item === undefined || list.includes(item) ? list : [...list, item]);
const FRESH = { reached: [], beat: 0, settled: false, helpOffered: false, misses: 0, notice: null } as const;

export function createLessonRules<S extends string>(stages: readonly S[], steps: Readonly<Record<S, readonly LessonStep[]>>) {
  type State = LessonState<S>;
  const last = stages[stages.length - 1]!;
  const create = (): State => ({
    ...FRESH, stage: stages[0]!, progress: Object.fromEntries(stages.map(stage => [stage, 0])) as Record<S, number>,
    answers: {}, performed: [], evidence: [], helped: [],
  });
  /** The step in hand, or null at the very end. */
  const current = (state: State): LessonStep | null => steps[state.stage][state.progress[state.stage]] ?? null;
  const isDone = (state: State, stage: S) => state.progress[stage] >= steps[stage].length;
  const stepDone = (state: State, id: string) => state.performed.includes(id);
  const complete = (state: State) => isDone(state, last);
  const canShowMe = (state: State) => {
    const step = current(state);
    return step !== null && step.kind !== 'watch' && !state.settled && (state.helpOffered || state.misses >= 2);
  };
  /** The button that moves a result or a "why" on, or null when there is none. */
  const watchButton = (state: State): string | null => {
    const step = current(state);
    if (step && state.settled) return 'Go on';
    if (step?.kind !== 'watch') return null;
    return state.beat + 1 < step.beats.length ? 'Next' : 'Go on';
  };

  /** The part that is playing by itself, or null when it waits for the child. */
  const playing = (state: State): { readonly key: string; readonly words: string; readonly hold: number } | null => {
    const step = current(state);
    if (step?.kind !== 'watch' || !step.plays || (step.plays === 'step' && state.beat + 1 >= step.beats.length)) return null;
    return { key: `${step.id} ${state.beat}`, words: step.beats[state.beat]!, hold: step.holds?.[state.beat] ?? 0 };
  };

  const finish = (state: State, step: LessonStep): State => {
    const next = {
      ...state, ...FRESH, progress: { ...state.progress, [state.stage]: state.progress[state.stage] + 1 },
      performed: once(state.performed, step.id), evidence: once(state.evidence, step.evidence),
    };
    return isDone(next, next.stage) && next.stage !== last ? { ...next, stage: stages[stages.indexOf(next.stage) + 1]! } : next;
  };
  /** A result stays in view until the child has looked. */
  const settle = (state: State, step: DoStep | ChoiceStep, text: string, helped: boolean): State => ({
    ...state, settled: true, helpOffered: false, misses: 0, reached: step.kind === 'do' ? step.goals.map(({ id }) => id) : [],
    evidence: once(state.evidence, step.evidence), helped: helped ? once(state.helped, state.stage) : state.helped, notice: { text, tone: 'success' },
  });
  const goTo = (state: State, stage: S): State => ({ ...state, ...FRESH, stage });
  /** The part from this step on, as if it had not been done yet. */
  const again = (state: State, from: number): State => {
    const redo = steps[state.stage].slice(from);
    const ids = redo.map(({ id }) => id);
    return {
      ...goTo(state, state.stage), progress: { ...state.progress, [state.stage]: from },
      performed: state.performed.filter(id => !ids.includes(id)),
      answers: Object.fromEntries(Object.entries(state.answers).filter(([id]) => !ids.includes(id))),
      evidence: state.evidence.filter(id => !redo.some(({ evidence }) => evidence === id)),
    };
  };

  function reduce(state: State, action: LessonAction): State {
    const step = current(state);
    switch (action.type) {
      case 'restart':
        return create();
      case 'back': {
        // One step back, to do that step again; from the start of a part, the last step of the part before.
        const [now, before] = [state.progress[state.stage], stages[stages.indexOf(state.stage) - 1]];
        if (now > 0) return again(state, now - 1);
        return before === undefined ? state : again(goTo(state, before), steps[before].length - 1);
      }
      case 'play-again':
        return { ...again(state, 0), helped: state.helped.filter(stage => stage !== state.stage) };
      case 'choose': {
        if (step?.kind !== 'choice' || state.settled) return state;
        const option = step.options.find(({ id }) => id === action.option);
        if (!option) return state;
        const answered = { ...state, answers: { ...state.answers, [step.id]: option.id } };
        if (step.correct === option.id) return settle(answered, step, option.reply, false);
        return { ...answered, misses: state.misses + 1, notice: { text: option.reply, tone: 'error' } };
      }
      case 'reach': {
        if (step?.kind !== 'do' || state.settled || step.id !== action.step || state.reached.includes(action.goal)) return state;
        const goal = step.goals.find(({ id }) => id === action.goal);
        if (!goal) return state;
        const next = { ...state, reached: [...state.reached, goal.id] };
        return step.goals.every(({ id }) => next.reached.includes(id)) ? settle(next, step, step.done, false) : { ...next, notice: { text: goal.reply, tone: 'success' } };
      }
      case 'hint': {
        if (step?.kind !== 'do' || state.settled) return state;
        // Advice about a thing goes when the child takes another.
        if (action.hint === null) return state.notice?.tone === 'info' ? { ...state, notice: null } : state;
        const text = step.hints[action.hint];
        return !text || state.notice?.text === text ? state : { ...state, notice: { text, tone: 'info' } };
      }
      case 'next-beat':
        if (step && state.settled) return finish(state, step);
        if (step?.kind !== 'watch') return state;
        return state.beat + 1 < step.beats.length ? { ...state, beat: state.beat + 1, notice: null } : finish(state, step);
      case 'offer-help':
        return step?.kind === 'do' && !state.settled && !state.helpOffered ? { ...state, helpOffered: true } : state;
      case 'show-me': {
        if (!canShowMe(state) || !step || step.kind === 'watch') return state;
        if (step.kind === 'do') return settle(state, step, step.done, true);
        const option = step.options.find(({ id }) => id === step.correct)!;
        return settle({ ...state, answers: { ...state.answers, [step.id]: option.id } }, step, option.reply, true);
      }
    }
  }
  return { create, current, isDone, stepDone, complete, canShowMe, watchButton, playing, reduce };
}
