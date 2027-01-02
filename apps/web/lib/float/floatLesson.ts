/**
 * What the chapter shows, says and accepts, in the four parts every chapter has: a first minute that plays by itself, the reason why, things to test by hand
 * with three easy questions, and quick notes. The words are the approved script in docs/superpowers/specs/2026-12-31-float-or-sink-brief.md.
 * They are for children who are new to English: whole explanations, but at most 15 easy words in a sentence, and six new words in the chapter.
 */
import { createLessonRules, type LessonState, type LessonStep } from '../lesson/lessonRules';
import type { SpotId } from './floatPlaces';

export const FLOAT_STAGES = ['intro', 'explain', 'activity', 'notes'] as const;
export type FloatStage = (typeof FLOAT_STAGES)[number];
/** The only new words of this chapter. Each is shown before it is used, and then always called the same. */
export const SCIENCE_WORDS = ['float', 'sink', 'balance', 'iron', 'steel', 'clay'] as const;

/** The things the child guesses about, and what really happens. Two are heavy and two are light, so neither gives the answer away. */
export const TESTED = { melon: 'float', bangle: 'sink', pencil: 'float', brick: 'sink' } as const;
export type Tested = keyof typeof TESTED;
export type Guess = 'float' | 'sink';
/** What the child guessed for each thing. Both answers are fine: a guess is how we find out. */
export type Guesses = Readonly<Partial<Record<Tested, Guess>>>;
export const isTested = (step: string | undefined): step is Tested => step !== undefined && step in TESTED;

/** A guess first, then the drop. The guess is a goal of its own, so nothing can be dropped before it. */
const test = (id: Tested, label: string, ask: string, go: string, done: string): LessonStep => ({
  kind: 'do', id, ask, ordered: true, evidence: `${id}-tested`,
  goals: [{ id: 'guess', label: 'Your guess', reply: go }, { id: 'drop', label, reply: done }],
  buttons: [{ id: 'float', label: 'Float' }, { id: 'sink', label: 'Sink' }, { id: 'drop', label: 'Drop it' }],
  hints: { guess: 'Make a guess first. Will it float or sink?', over: 'Hold it over the water, then let it go.' }, done,
});

export const FLOAT_STEPS: Record<FloatStage, readonly LessonStep[]> = {
  // Told as a teacher tells it. What only has to be watched plays on by itself, with the same short pause after every line.
  intro: [
    { kind: 'watch', id: 'hello', plays: 'on', beats: ['Hello, and welcome to our village pond! I am so happy that you are here.'] },
    {
      kind: 'watch', id: 'two', plays: 'on', evidence: 'two-seen',
      beats: ['Some things stay on top of the water, like this flower. We say they float.', 'Other things go down to the bottom, like this nail. We say they sink.'],
    },
    {
      kind: 'watch', id: 'heavy', plays: 'on', evidence: 'log-seen',
      beats: [
        'Many people think that heavy things always sink. Let us see if that is true.', 'This log is so heavy that you cannot lift it. But look, it floats!',
        'The nail is small and light, but it sinks. So why does this happen?',
      ],
    },
    { kind: 'watch', id: 'today', plays: 'on', beats: ['First, we will find out why. After that, you will test things yourself!'] },
  ],
  explain: [
    {
      kind: 'watch', id: 'wood', plays: 'on', evidence: 'wood-weighed',
      beats: [
        'Here is a block of wood, and here is water. Both are the same size.', 'We put them on a balance. The water goes down, so the water is heavier.',
        'Wood is lighter than the same size of water. That is why this wood floats.',
      ],
    },
    {
      kind: 'watch', id: 'iron', plays: 'on', evidence: 'iron-weighed',
      beats: [
        'Now we take a block of iron. It is also the same size as the water.', 'This time the iron goes down. Iron is much heavier than the same size of water.',
        'That is why iron sinks, even when it is as small as a nail.',
      ],
    },
    {
      kind: 'watch', id: 'push', plays: 'on', evidence: 'push-seen',
      beats: ['Now look under the water. Water pushes up on everything that is in it.', 'The push is strong enough to hold the wood. But the iron is too heavy for it.'],
    },
    {
      kind: 'watch', id: 'air', plays: 'on', evidence: 'air-seen',
      beats: [
        'This bowl is made of steel, and steel is heavy. So why does the bowl float?', 'There is air inside the bowl, and air is very light. So the bowl floats.',
        'Now we fill the bowl with water. The air goes out, and the bowl sinks.',
      ],
    },
  ],
  activity: [
    { kind: 'watch', id: 'plan', plays: 'on', beats: ['Now it is your turn! Make a guess first, then drop the thing in the water.'] },
    test('melon', 'The watermelon', 'This watermelon is big and heavy. Do you think it will float or sink?', 'Good guess! Now drop it in the water.', 'It floats! The watermelon is heavy, but the same size of water is even heavier.'),
    test('bangle', 'The bangle', 'This glass bangle is small and light. Will it float or sink?', 'Let us test your guess. Drop it in!', 'It sinks! It is small, but glass is heavier than the same size of water.'),
    test('pencil', 'The pencil', 'Here is a pencil. Think about what it is made of. Will it float?', 'Now put it on the water and see.', 'It floats! A pencil is made of wood, and this wood is light for its size.'),
    test('brick', 'The brick', 'This brick is just as heavy as the watermelon. What will it do?', 'Now drop the brick and watch closely.', 'It sinks! It is as heavy as the watermelon, but it is much smaller.'),
    { kind: 'watch', id: 'ball', plays: 'on', beats: ['This ball of clay sinks. Can you make the same clay float?'] },
    {
      kind: 'do', id: 'clay', ask: 'Press the clay to make a boat. Then put it on the water.', ordered: true, evidence: 'clay-floated',
      goals: [
        { id: 'shape', label: 'A clay boat', reply: 'Now it looks like a boat. Put it on the water.' },
        { id: 'drop', label: 'On the water', reply: 'It floats! It is the same clay, but now the boat has air inside.' },
      ],
      buttons: [{ id: 'press', label: 'Press' }, { id: 'drop', label: 'Put on water' }],
      hints: { more: 'Good! Press the middle again.', over: 'Hold it over the water, then let it go.' },
      done: 'It floats! It is the same clay, but now the boat has air inside.',
    },
    {
      kind: 'choice', id: 'quiz-heavy', ask: 'Now think about all the things you tested. Do heavy things always sink?', correct: 'no',
      options: [
        { id: 'yes', label: 'Yes, always', reply: 'Not this time. Look at the big watermelon. Where is it?' },
        { id: 'no', label: 'No, not always', reply: 'That is right! The watermelon is heavy, but it floats.' },
      ],
    },
    {
      kind: 'choice', id: 'quiz-boat', ask: 'The clay ball sinks, but the clay boat floats. Why does the boat float?', correct: 'air',
      options: [
        { id: 'air', label: 'It has air inside', reply: 'Yes! The boat has air inside, and air is very light.' },
        { id: 'less', label: 'It has less clay', reply: 'Not this time. It is the same clay. Think about what is inside the boat.' },
      ],
    },
    {
      kind: 'choice', id: 'quiz-key', ask: 'Here is an iron key. It is small and light. Will it float or sink?', correct: 'sink', evidence: 'quiz-done',
      options: [
        { id: 'float', label: 'It will float', reply: 'Not this time. Think about the iron nail. What did it do?' },
        { id: 'sink', label: 'It will sink', reply: 'Yes, it sinks! Iron is heavier than the same size of water.' },
      ],
    },
  ],
  notes: [
    {
      kind: 'watch', id: 'remember', plays: 'on', evidence: 'notes-read',
      beats: [
        'Let us remember what we learned. Heavy things can float, and light things can sink.', 'A thing floats when it is lighter than the same size of water.',
        'A thing sinks when it is heavier than the same size of water.', 'Water pushes things up. Air inside a thing can help it float.',
      ],
    },
  ],
};

/** The quiet after every line, in seconds. Each clip ends with half a quiet second of its own, so the child hears about one second. */
export const PAUSE = 0.6;
/** A result is looked at for at least this long before the next thing comes, in seconds. */
export const LOOK = 3.2;
export const FLOAT_TITLES: Record<FloatStage, string> = { intro: 'Hello', explain: 'Why does it float?', activity: 'You try', notes: 'Remember this' };
/** Said and shown at the very end. */
export const WELL_DONE = 'Well done! Now you can test things at home in a bucket of water.';
const EVIDENCE_WORDS: Readonly<Record<string, string>> = {
  'two-seen': 'The flower floats, the nail sinks', 'log-seen': 'A heavy log floats', 'wood-weighed': 'Wood is lighter than water', 'iron-weighed': 'Iron is heavier than water',
  'push-seen': 'Water pushes things up', 'air-seen': 'A bowl with air inside floats', 'melon-tested': 'Watermelon: floats', 'bangle-tested': 'Glass bangle: sinks',
  'pencil-tested': 'Pencil: floats', 'brick-tested': 'Brick: sinks', 'clay-floated': 'You made a clay boat', 'quiz-done': 'Three questions answered', 'notes-read': 'Four notes to remember',
};

export type FloatState = LessonState<FloatStage>;
export const RULES = createLessonRules(FLOAT_STAGES, FLOAT_STEPS);
export const evidenceWords = (ids: readonly string[]) => ids.flatMap(id => EVIDENCE_WORDS[id] ?? []);
/** What to do or look at now. */
export function floatPrompt(state: FloatState): string {
  const step = RULES.current(state);
  if (!step) return WELL_DONE;
  if (step.kind === 'watch') return step.beats[state.beat]!;
  return step.kind === 'do' && state.settled ? 'Well done! Look at it. The next thing is coming.' : step.ask;
}
/** What plays by itself now. A result also gives way to the next thing by itself, once it has been heard and seen. */
export function playingNow(state: FloatState): ReturnType<typeof RULES.playing> {
  const step = RULES.current(state);
  return step && state.settled && state.notice ? { key: `${step.id} done`, words: state.notice.text, hold: LOOK } : RULES.playing(state);
}

/** Where the child is for each part of each explanation. */
const PLACE_OF: Readonly<Record<string, readonly SpotId[]>> = {
  hello: ['opening'], two: ['tank', 'tank'], heavy: ['tank', 'pond', 'tank'], today: ['table'],
  wood: ['balance', 'balance', 'balance'], iron: ['balance', 'balance', 'balance'], remember: ['tank', 'tank', 'tank', 'tank'],
  push: ['tank', 'tank'], air: ['tank', 'tank', 'tank'], 'quiz-heavy': ['tank'], 'quiz-boat': ['tank'],
};
/** Which place the child is at. The opening view shows before the lesson starts. */
export function spotIdFor(state: FloatState, started: boolean): SpotId {
  if (!started) return 'opening';
  const step = RULES.current(state);
  return step ? PLACE_OF[step.id]?.[state.beat] ?? 'table' : 'tank';
}
