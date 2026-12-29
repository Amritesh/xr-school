'use client';

import type { ReactNode } from 'react';
import type {
  LessonSnapshot,
} from '@xr-school/simulation-runtime';
import { ClassroomSync } from '../robotree/ClassroomSync';
import BrowserExperienceHud from './BrowserExperienceHud';
import ExperienceFocusGuide, {
  type FocusGuideState,
} from './ExperienceFocusGuide';
import LessonGlass, { type LessonGlassProps } from './LessonGlass';
import LaunchPortal, { type ExperiencePreferences } from './LaunchPortal';
import './simulation-experience.css';

interface SimulationExperienceShellProps {
  simulationId?: string;
  title: string;
  classContext: string;
  objective: string;
  snapshot: LessonSnapshot;
  started: boolean;
  preferences: ExperiencePreferences;
  onPreferencesChange(preferences: ExperiencePreferences): void;
  onStartBrowser(): void;
  onEnterVr?: () => void;
  onPrevious(): void;
  onNext(): void;
  evidence: readonly string[];
  scaleNote?: string;
  completed?: boolean;
  completionEyebrow?: string;
  completionHeadline?: string;
  completionBody?: string;
  completionActionLabel?: string;
  primaryAction?: {
    label: string;
    disabled?: boolean;
    onActivate(): void;
  };
  choices?: readonly { id: string; label: string; onActivate(): void }[];
  assessment?: {
    promptId: string;
    question: string;
    options: readonly { id: string; label: string }[];
    selectedId?: string;
    feedback?: string;
    onAnswer(optionId: string): void;
  };
  caption?: string;
  feedback?: string;
  /** 'error' shows the feedback in red with a ✕ (design language 3.1a). */
  feedbackTone?: 'error' | 'info';
  onReplayNarration?: () => void;
  onRestart?: () => void;
  /** Ask this question before restarting, e.g. "Start again from Step 1?". */
  confirmRestart?: string;
  /** Show the shared mute, volume and captions controls beside Replay narration; 'no-captions' where the words are always on screen. */
  soundControls?: boolean | 'no-captions';
  /** Reserve Back's and Continue's places while they are hidden, so nothing moves when they appear. */
  steadyActions?: boolean;
  helpText?: string;
  focusGuide?: FocusGuideState;
  error?: string;
  projector?: boolean;
  /** Opt in to the glass lesson layout (design language, section 9): it takes the place of every other panel. */
  glass?: LessonGlassProps;
  children: ReactNode;
}

export default function SimulationExperienceShell({
  simulationId,
  title,
  classContext,
  objective,
  snapshot,
  started,
  preferences,
  onPreferencesChange,
  onStartBrowser,
  onEnterVr,
  onPrevious,
  onNext,
  evidence,
  scaleNote,
  completed = false,
  completionEyebrow,
  completionHeadline,
  completionBody,
  completionActionLabel,
  primaryAction,
  choices,
  assessment,
  caption,
  feedback,
  feedbackTone,
  onReplayNarration,
  onRestart,
  confirmRestart,
  soundControls = false,
  steadyActions = false,
  helpText,
  focusGuide,
  error,
  projector = false,
  glass,
  children,
}: SimulationExperienceShellProps) {
  return (
    <main
      className="simulation-experience"
      data-simulation-id={simulationId ?? snapshot.experienceId}
      data-stage-id={snapshot.stageId}
      data-projector={projector}
      data-reduced-motion={preferences.reducedMotion}
    >
      <div className="simulation-experience__world">{children}</div>
      <ClassroomSync
        stageIndex={snapshot.stageIndex}
        stageCount={snapshot.stageCount}
        completed={completed || snapshot.lessonComplete}
        started={started}
      />
      {started && !error && focusGuide && (
        <ExperienceFocusGuide {...focusGuide} />
      )}
      {!started && !error && (
        <LaunchPortal
          title={title}
          classContext={classContext}
          objective={objective}
          preferences={preferences}
          onPreferencesChange={onPreferencesChange}
          onStartBrowser={onStartBrowser}
          onEnterVr={onEnterVr}
        />
      )}
      {started && !error && glass && <LessonGlass {...glass} />}
      {started && !error && !glass && (
        <BrowserExperienceHud
          title={title}
          snapshot={snapshot}
          evidence={evidence}
          scaleNote={scaleNote}
          completed={completed}
          completionEyebrow={completionEyebrow}
          completionHeadline={completionHeadline}
          completionBody={completionBody}
          completionActionLabel={completionActionLabel}
          primaryAction={primaryAction}
          choices={choices}
          assessment={assessment}
          caption={caption}
          feedback={feedback}
          feedbackTone={feedbackTone}
          onReplayNarration={onReplayNarration}
          onRestart={onRestart}
          confirmRestart={confirmRestart}
          soundControls={soundControls}
          steadyActions={steadyActions}
          helpText={helpText}
          onPrevious={onPrevious}
          onNext={onNext}
        />
      )}
      {error && (
        <section className="simulation-experience__error" role="alert">
          <span>Experience paused</span>
          <h1>The simulation could not continue.</h1>
          <p>{error}</p>
        </section>
      )}
      <p className="sr-only" aria-live="polite">{snapshot.cue}</p>
    </main>
  );
}

export type { ExperiencePreferences };
