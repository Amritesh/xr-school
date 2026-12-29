import type {
  LessonSnapshot,
} from '@xr-school/simulation-runtime';
import BrowserExperienceHud from './BrowserExperienceHud';

const IN_PROGRESS_SNAPSHOT: LessonSnapshot = {
  experienceId: 'pollination-story',
  objective: 'Compare the treatment and control flowers.',
  stageIndex: 4,
  stageCount: 7,
  stageId: 'stage-compare',
  stageTitle: 'Compare treatment and control',
  cue: 'Look at both flowers and note what changed after pollination.',
  performedActionIds: [],
  recordedEvidenceIds: [],
  stageComplete: false,
  lessonComplete: false,
};

const COMPLETE_STAGE_SNAPSHOT: LessonSnapshot = {
  ...IN_PROGRESS_SNAPSHOT,
  performedActionIds: ['compare-flowers'],
  recordedEvidenceIds: ['treatment-fruited'],
  stageComplete: true,
};

const noAction = () => {};

const meta = {
  title: 'Simulation Experience/BrowserExperienceHud',
  component: BrowserExperienceHud,
  parameters: {
    layout: 'fullscreen',
    a11y: {
      notes: 'Back/Continue only render when they would do something; the evidence drawer is a native disclosure button.',
    },
  },
};

export default meta;

export const Default = {
  args: {
    title: 'Pollination Lab',
    snapshot: COMPLETE_STAGE_SNAPSHOT,
    evidence: ['The treatment flower set fruit; the untouched control did not.'],
    onPrevious: noAction,
    onNext: noAction,
  },
};

export const EmptyState = {
  args: {
    title: 'Pollination Lab',
    snapshot: IN_PROGRESS_SNAPSHOT,
    evidence: [],
    onPrevious: noAction,
    onNext: noAction,
  },
};

export const LoadingState = {
  args: {
    title: 'Pollination Lab',
    snapshot: { ...IN_PROGRESS_SNAPSHOT, stageIndex: 0 },
    evidence: [],
    scaleNote: 'Calibrating the garden scale before the first stage begins…',
    onPrevious: noAction,
    onNext: noAction,
  },
};

export const ErrorState = {
  args: {
    title: 'Pollination Lab',
    snapshot: IN_PROGRESS_SNAPSHOT,
    evidence: [],
    scaleNote: 'The enlarged flower model failed to load — showing life-size scale instead.',
    onPrevious: noAction,
    onNext: noAction,
  },
};

export const FeedbackState = {
  args: {
    ...Default.args,
    snapshot: IN_PROGRESS_SNAPSHOT,
    feedback: 'Good observation. Now compare the visible evidence before continuing.',
  },
};

export const ChoicesState = {
  args: {
    ...Default.args,
    snapshot: IN_PROGRESS_SNAPSHOT,
    choices: [
      { id: 'control', label: 'Inspect control flower', onActivate: noAction },
      { id: 'treatment', label: 'Inspect treated flower', onActivate: noAction },
    ],
  },
};

// The completion panel's copy is per-simulation (completionEyebrow/
// Headline/Body/ActionLabel) rather than hardcoded, so a second simulation
// (here, the Class 7 Breathing Process lab) can show its own summary
// instead of inheriting Pollination's "Cycle observed and recorded" text.
export const CustomCompletion = {
  args: {
    title: 'Human Respiratory System Lab',
    snapshot: { ...COMPLETE_STAGE_SNAPSHOT, lessonComplete: true },
    evidence: [
      'Diaphragm flattened and the rib cage lifted as air moved in',
      'Diaphragm domed upward and the rib cage fell as air moved out',
    ],
    completed: true,
    completionEyebrow: 'Model complete',
    completionHeadline: 'Breathing cycle observed and recorded',
    completionBody: 'You traced the airway, located the lungs and diaphragm, triggered inhalation and exhalation, zoomed into the alveoli, and compared the two phases of the breathing cycle.',
    completionActionLabel: 'Review final comparison',
    onPrevious: noAction,
    onNext: noAction,
  },
};

/** A wrong answer shown in red with a cross, so the mistake does not rely on colour alone. */
export const MistakeFeedback = {
  args: {
    ...Default.args,
    snapshot: IN_PROGRESS_SNAPSHOT,
    feedback: 'Not quite. That flower was never touched by a bee.',
    feedbackTone: 'error',
  },
};

/** Opt-in lesson sound controls (replay, mute, volume, captions), a restart that asks first and buttons that keep their place. */
export const SoundAndSteadyControls = {
  args: {
    ...Default.args,
    snapshot: IN_PROGRESS_SNAPSHOT,
    onReplayNarration: noAction,
    onRestart: noAction,
    soundControls: true,
    confirmRestart: 'Start again from Step 1?',
    steadyActions: true,
  },
};

/** For a lesson whose panel always shows the guide's words, so a captions button would do nothing. */
export const SoundWithoutCaptionsButton = {
  args: {
    ...SoundAndSteadyControls.args,
    soundControls: 'no-captions',
  },
};
