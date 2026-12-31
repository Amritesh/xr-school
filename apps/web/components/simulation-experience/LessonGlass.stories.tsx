import type { LessonLayout } from '@/lib/lesson-layout/lessonLayout';
import LessonGlass from './LessonGlass';

const LESSON: LessonLayout = {
  chapter: 'Sample chapter', tint: 'outdoors',
  stops: [{ title: 'First stop', found: ['A clear sheet lets light pass.'], done: true }, { title: 'Second stop', found: [], done: false }],
  stop: 1, question: 'Which one makes the darkest shadow?', phases: ['Question', 'Try', 'Compare', 'Why', 'Use it'], phase: 0,
  step: 'second:guess', kind: 'choice', instruction: 'A sunbeam comes through the leaves. Which one will make the darkest shadow?',
  guide: { now: 'Which one makes the darkest shadow?', how: 'Then pick one answer' }, host: { words: 'Take your time and look.', tone: 'info', said: false },
  turn: 'Pick one', choices: [{ id: 'clear', label: 'The clear sheet' }, { id: 'leaf', label: 'The big leaf' }, { id: 'umbrella', label: 'The umbrella' }],
  settled: false, notes: null, markers: [{ shape: 'arrow', colour: '#FFC300', label: 'Use this next' }], back: true, next: { label: 'Go on', on: false },
};
const noAction = () => {};
const actions = { onChoice: noAction, onBack: noAction, onNext: noAction, onHelp: noAction, onRestart: noAction, confirmRestart: 'Start again from Stop 1?' };

const meta = {
  title: 'Simulation Experience/LessonGlass',
  component: LessonGlass,
  parameters: {
    layout: 'fullscreen',
    a11y: { notes: 'Instructions and replies are polite live regions. Folding, More and the list of stops are disclosure buttons.' },
  },
};

export default meta;

export const Default = { args: { layout: LESSON, ...actions } };

/** Nothing has been found yet, so there are no notes. */
export const EmptyState = { args: { layout: { ...LESSON, stop: 0, stops: LESSON.stops.map(stop => ({ ...stop, found: [], done: false })), markers: [], back: false }, ...actions } };

/** Hands-on, with one of two things tried: the cards fold themselves. */
export const LoadingState = {
  args: {
    layout: {
      ...LESSON, kind: 'do', phase: 1, step: 'second:try', turn: 'Hold it in the sunbeam', instruction: 'Hold each one in the sunbeam.', guide: { now: 'Pick up the leaf', how: '2 of 2. Reach out or point' },
      choices: [{ id: 'clear', label: 'Hold the clear sheet', note: 'Almost no shadow', state: 'done' }, { id: 'leaf', label: 'Hold the leaf' }],
      notes: { rows: [{ label: 'Clear sheet', values: ['Almost no shadow'] }, { label: 'Leaf', values: [] }] },
    },
    ...actions,
  },
};

/** A wrong answer, and something the teacher must know. */
export const ErrorState = {
  args: {
    layout: { ...LESSON, tint: 'classroom', choices: LESSON.choices.map(choice => (choice.id === 'clear' ? { ...choice, state: 'bad' as const } : choice)), host: { words: 'Light goes straight through the clear sheet. Try again.', tone: 'bad', said: true } },
    ...actions, alert: 'VR did not start. You can go on here.', onAlertRead: noAction,
  },
};

/** A chapter without the five parts: a number always in view, six live buttons, and one tap open. */
export const LiveMeter = {
  args: {
    layout: {
      ...LESSON, unit: 'Step', phases: [], phase: 0, kind: 'do', step: 'storm', pressInVr: true, question: 'Where should the rain go?', instruction: 'The storm is here. Open one store at a time.',
      guide: { now: 'Open the soak pit', how: '2 of 4 stores filled' },
      meter: { label: 'Water saved', value: '7,747 / 10,000 L', parts: [{ share: 0.5, colour: '#00D0FF', name: 'Tanks and pond' }, { share: 0.27, colour: '#4ADE80', name: 'Into the ground' }], detail: 'Lost down the drain: 420 L' },
      turn: 'Open a store', choices: [
        { id: 'tank', label: 'Tank', note: '1,900 / 2,000 L', state: 'done', fill: 0.95 }, { id: 'pond', label: 'Pond', note: '3,100 / 5,000 L', state: 'held', fill: 0.62 },
        { id: 'pit', label: 'Soak pit', note: '800 / 3,000 L', fill: 0.27 }, { id: 'garden', label: 'Garden', note: '0 / 1,000 L', fill: 0 },
        { id: 'leaves', label: 'Clear the leaves', disabled: true }, { id: 'pause', label: 'Pause' },
      ],
    } satisfies LessonLayout,
    ...actions,
  },
};

/** One side, one glow: hands-on work, where the card asks what to find out and only the pop-up says what to do. */
export const Guided = {
  args: {
    layout: {
      ...LESSON, guided: true, unit: 'Step', phases: [], phase: 0, kind: 'do', step: 'touch', aim: 'Where does the pollen go?', instruction: 'Touch the anther.',
      guide: { now: 'Touch the yellow anther', how: 'Reach out or point' }, turn: 'Your turn', choices: [],
    } satisfies LessonLayout,
    ...actions,
  },
};

/** An explanation that goes on by itself: nothing asks to be pressed, and it can be paused. */
export const GuidedPlaying = {
  args: {
    layout: {
      ...LESSON, guided: true, plays: true, unit: 'Step', phases: [], phase: 0, kind: 'watch', step: 'hello', question: 'Welcome', instruction: 'This is our school garden.',
      choices: [{ id: 'pause', label: 'Pause' }], markers: [], next: { label: 'Next', on: true },
    } satisfies LessonLayout,
    ...actions,
  },
};
