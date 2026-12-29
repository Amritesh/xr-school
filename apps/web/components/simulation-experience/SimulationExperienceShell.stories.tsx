import type {
  LessonSnapshot,
} from '@xr-school/simulation-runtime';
import { Default as Glass } from './LessonGlass.stories';
import SimulationExperienceShell, {
  type ExperiencePreferences,
} from './SimulationExperienceShell';

const COMPLETE_SNAPSHOT: LessonSnapshot = {
  experienceId: 'experience-story',
  objective: 'Compare the current reading and bulb response.',
  stageIndex: 2,
  stageCount: 4,
  stageId: 'stage-resistance',
  stageTitle: 'Change the resistance',
  cue: 'Try the 200 Ω resistor and compare both pieces of evidence.',
  performedActionIds: ['place-resistor'],
  recordedEvidenceIds: ['current-dropped'],
  stageComplete: true,
  lessonComplete: false,
};

const INCOMPLETE_SNAPSHOT: LessonSnapshot = {
  ...COMPLETE_SNAPSHOT,
  performedActionIds: [],
  recordedEvidenceIds: [],
  stageComplete: false,
};

const PREFERENCES: ExperiencePreferences = {
  audio: true,
  subtitles: true,
  comfort: true,
  seated: false,
  reducedMotion: false,
};

const noAction = () => {};

const WORLD = (
  <div style={{
    width: '100%',
    height: '100%',
    background: 'radial-gradient(circle at 50% 45%, #313684, #080b1c 68%)',
  }} />
);

const meta = {
  title: 'Simulation Experience/SimulationExperienceShell',
  component: SimulationExperienceShell,
  parameters: {
    layout: 'fullscreen',
    a11y: {
      notes: 'The central world stays unobstructed; live guidance is announced politely and all controls are native buttons or inputs.',
    },
  },
};

export default meta;

export const Default = {
  args: {
    title: 'Circuit Lab',
    classContext: 'Class 8 Physics',
    objective: COMPLETE_SNAPSHOT.objective,
    snapshot: COMPLETE_SNAPSHOT,
    started: true,
    preferences: PREFERENCES,
    onPreferencesChange: noAction,
    onStartBrowser: noAction,
    onEnterVr: noAction,
    onPrevious: noAction,
    onNext: noAction,
    evidence: ['More resistance produced less current.'],
    focusGuide: {
      direction: 'right',
      label: 'Look toward the resistor',
      visible: true,
    },
    children: WORLD,
  },
};

export const EmptyState = {
  args: {
    ...Default.args,
    snapshot: INCOMPLETE_SNAPSHOT,
    evidence: [],
    focusGuide: {
      direction: 'forward',
      label: '',
      visible: false,
    },
  },
};

export const LoadingState = {
  args: {
    ...Default.args,
    title: 'Preparing Circuit Lab',
    objective: 'Calibrating the workbench, materials, and interaction scale.',
    snapshot: INCOMPLETE_SNAPSHOT,
    started: false,
    focusGuide: {
      direction: 'forward',
      label: 'Locating the experiment target…',
      visible: true,
    },
  },
};

export const ErrorState = {
  args: {
    ...Default.args,
    error: 'The verified circuit model could not be loaded. Retry the experience.',
    focusGuide: {
      direction: 'left',
      label: 'Return to the experiment bench',
      visible: true,
    },
  },
};

export const FeedbackState = {
  args: {
    ...Default.args,
    snapshot: INCOMPLETE_SNAPSHOT,
    feedback: 'The first observation is recorded; use it to explain the next choice.',
  },
};

export const ChoicesState = {
  args: {
    ...Default.args,
    snapshot: INCOMPLETE_SNAPSHOT,
    choices: [
      { id: 'ten-ohm', label: 'Try 10 Ω', onActivate: noAction },
      { id: 'two-hundred-ohm', label: 'Try 200 Ω', onActivate: noAction },
    ],
  },
};

// completionEyebrow/Headline/Body/ActionLabel pass through to
// BrowserExperienceHud so each simulation can show its own completion
// summary instead of a hardcoded, Pollination-specific one.
export const CustomCompletion = {
  args: {
    ...Default.args,
    snapshot: { ...COMPLETE_SNAPSHOT, lessonComplete: true },
    completed: true,
    completionEyebrow: 'Model complete',
    completionHeadline: 'Breathing cycle observed and recorded',
    completionBody: 'You traced the airway, located the lungs and diaphragm, triggered inhalation and exhalation, zoomed into the alveoli, and compared the two phases of the breathing cycle.',
    completionActionLabel: 'Review final comparison',
  },
};

/** The shell with the opt-in lesson sound controls, red mistakes, a restart that asks first and steady buttons. */
export const LessonControls = {
  args: {
    ...Default.args,
    snapshot: INCOMPLETE_SNAPSHOT,
    feedback: 'Not quite. Try the other resistor.',
    feedbackTone: 'error',
    onReplayNarration: noAction,
    onRestart: noAction,
    soundControls: true,
    confirmRestart: 'Start again from Step 1?',
    steadyActions: true,
  },
};

/** The shell with the opt-in glass lesson layout in place of the older panels. */
export const GlassLesson = {
  args: { ...Default.args, title: 'Sample chapter', glass: Glass.args },
};
