/**
 * What the chapter shows, says and accepts, in the four parts every chapter has: a first minute that plays by itself, Pixi's explanation, one job to do by
 * hand with three easy questions, and quick notes. About five minutes in all.
 * The words are for children who are new to English: at most 10 words in a sentence, and six science words in the chapter.
 */
import { createLessonRules, type LessonState, type LessonStep } from '../lesson/lessonRules';

export const POLLEN_STAGES = ['intro', 'explain', 'activity', 'notes'] as const;
export type PollenStage = (typeof POLLEN_STAGES)[number];
/** The only science words of this chapter; self-pollination and cross-pollination are two kinds of one of them. Each is shown, named and said in plain words, and then always called the same. */
export const SCIENCE_WORDS = ['anther', 'pollen', 'stigma', 'ovary', 'pollination', 'fertilisation'] as const;

export const POLLEN_STEPS: Record<PollenStage, readonly LessonStep[]> = {
  // Every line has a clip in the school's one voice; a test checks it. New words here need a clip too, or a computer voice says them.
  // The first minute plays by itself: who is speaking, what the chapter is called, the whole cycle once, and what the child will do.
  intro: [
    { kind: 'watch', id: 'hello', plays: 'on', beats: ['Hello! I am Pixi. This is our school garden.', 'Today we learn how a flower becomes a fruit.'] },
    {
      kind: 'watch', id: 'round', plays: 'on', evidence: 'cycle-seen', holds: [7.5, 5.5, 4.5],
      beats: ['Seeds grow into new plants.', 'The flower becomes a pumpkin.', 'It makes flowers, fruit and new seeds again!'],
    },
    {
      kind: 'watch', id: 'plants', plays: 'on', evidence: 'net-stops-bees', holds: [4, 4, 5],
      beats: ['Look at this plant. It has big pumpkins.', 'This plant has a net. It has no pumpkins.', 'The net stops the bee. Does a plant need bees?'],
    },
    { kind: 'watch', id: 'today', plays: 'on', beats: ['You will be the bee!'] },
  ],
  explain: [
    {
      kind: 'watch', id: 'parts', plays: 'step', evidence: 'parts-named',
      beats: [
        'This is a flower. I made it very big.', 'These are petals. Their bright colour calls the bees.', 'These are anthers. They make yellow dust, called pollen.',
        'This is the stigma. It is sticky, like glue.', 'This is the ovary. It can become a fruit.',
      ],
    },
    { kind: 'watch', id: 'pollination', plays: 'step', evidence: 'pollination-named', beats: ['Pollen goes from the anther to the stigma. This is called pollination.'] },
    { kind: 'watch', id: 'bee', plays: 'step', holds: [4, 4], beats: ['Who carries the pollen? This bee does! Pollen sticks to its hair.', 'The bee goes to the next flower. Pollen falls on the stigma.'] },
    { kind: 'watch', id: 'others', plays: 'step', evidence: 'carriers-met', beats: ['A butterfly, a bird and the wind also carry pollen.'] },
    {
      kind: 'watch', id: 'kinds', plays: 'step', evidence: 'kinds-seen', holds: [5, 5],
      beats: ['Pollen can stay on the same plant. This is self-pollination.', 'A bee can take pollen to another plant. This is cross-pollination.'],
    },
    {
      kind: 'watch', id: 'inside', plays: 'step', evidence: 'fertilisation-named', holds: [3, 4.5, 3.5, 4],
      beats: ['Now look inside a flower. Pollen is on the stigma.', 'A thin tube grows down to a tiny egg.', 'Pollen and egg join. This is called fertilisation.', 'The egg becomes a seed. The ovary becomes a fruit.'],
    },
    {
      kind: 'watch', id: 'cycle', plays: 'step', evidence: 'sprout-seen', holds: [5, 5, 4],
      beats: ['A seed drinks water in the soil. First, a root grows down.', 'Then a small shoot grows up. It is a new plant!', 'It makes flowers, fruit and new seeds again!'],
    },
  ],
  activity: [
    { kind: 'watch', id: 'plan', beats: ['Now you try! No bee can come in here. You will be the bee!'] },
    {
      kind: 'do', ordered: true, id: 'carry', ask: 'Take pollen from the anther. Put it on the stigma.', evidence: 'pollen-carried',
      goals: [{ id: 'take', label: 'Take pollen', reply: 'You have pollen! Now touch the stigma.' }, { id: 'dab', label: 'Touch the stigma', reply: 'The pollen sticks.' }],
      buttons: [{ id: 'take', label: 'Take pollen' }, { id: 'dab', label: 'Touch the stigma' }],
      hints: { empty: 'First take pollen from the anther.' },
      done: 'Pollen is on the stigma. This is pollination!',
    },
    {
      kind: 'do', id: 'tube', ask: 'Pull the tube down to the egg.', evidence: 'tube-pulled',
      goals: [{ id: 'joined', label: 'The tube is at the egg', reply: 'The tube is at the egg.' }],
      buttons: [{ id: 'down', label: 'Tube down' }],
      hints: { stop: 'Good. Pull it more, down to the ring.' },
      done: 'Pollen and egg join. This is fertilisation!',
    },
    { kind: 'watch', id: 'grown', evidence: 'pumpkin-grown', beats: ['Look! The flower becomes a pumpkin. You did it!'] },
    {
      kind: 'choice', id: 'quiz-stigma', ask: 'Where does the pollen go?', correct: 'stigma',
      options: [{ id: 'leaf', label: 'To a leaf', reply: 'Not a leaf. It goes to the sticky part.' }, { id: 'stigma', label: 'To the stigma', reply: 'Yes! It goes to the stigma.' }],
    },
    {
      kind: 'choice', id: 'quiz-kinds', ask: 'A bee takes pollen to another plant. What is this called?', correct: 'cross',
      options: [
        { id: 'self', label: 'Self-pollination', reply: 'Not this one. Self means the same plant.' },
        { id: 'cross', label: 'Cross-pollination', reply: 'Yes! Another plant means cross-pollination.' },
      ],
    },
    {
      kind: 'choice', id: 'quiz-fruit', ask: 'What does the ovary become?', correct: 'fruit', evidence: 'quiz-done',
      options: [{ id: 'fruit', label: 'A fruit', reply: 'Yes! It becomes a fruit.' }, { id: 'petal', label: 'A petal', reply: 'Not a petal. Think of the pumpkin.' }],
    },
  ],
  notes: [
    {
      kind: 'watch', id: 'remember', plays: 'step', evidence: 'notes-read',
      beats: ['Pollen goes to the stigma. This is pollination.', 'Pollen and egg join. This is fertilisation.', 'The ovary becomes a fruit with seeds.', 'Seeds grow into new plants.'],
    },
  ],
};

export const POLLEN_TITLES: Record<PollenStage, string> = { intro: 'Welcome', explain: 'From flower to fruit', activity: 'Be the bee!', notes: 'Remember this' };
/** Said and shown at the very end. */
export const WELL_DONE = 'Well done! You were the bee today.';
const EVIDENCE_WORDS: Readonly<Record<string, string>> = {
  'net-stops-bees': 'The net stops the bees', 'parts-named': 'Petals, anther, stigma, ovary', 'pollination-named': 'Pollination: pollen goes to the stigma', 'carriers-met': 'Bee, butterfly, bird and wind carry pollen',
  'fertilisation-named': 'Fertilisation: pollen and egg join', 'kinds-seen': 'Self-pollination: same plant. Cross-pollination: another plant', 'sprout-seen': 'A seed grows a root, then a shoot', 'cycle-seen': 'Seed, plant, flower, fruit, seed', 'pollen-carried': 'You carried pollen, like a bee', 'tube-pulled': 'The tube goes to the egg', 'pumpkin-grown': 'You grew a pumpkin', 'quiz-done': 'Three questions answered', 'notes-read': 'Four notes to remember',
};

export type PollenState = LessonState<PollenStage>;
export const RULES = createLessonRules(POLLEN_STAGES, POLLEN_STEPS);
export const evidenceWords = (ids: readonly string[]) => ids.flatMap(id => EVIDENCE_WORDS[id] ?? []);
/** What to do or look at now. */
export function pollenPrompt(state: PollenState): string {
  const step = RULES.current(state);
  if (!step) return WELL_DONE;
  if (step.kind === 'watch') return step.beats[state.beat]!;
  return step.kind === 'do' && state.settled ? 'Well done! Look at it. Then press Go on.' : step.ask;
}
