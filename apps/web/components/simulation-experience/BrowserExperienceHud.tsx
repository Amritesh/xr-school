'use client';

import { useState } from 'react';
import type {
  LessonSnapshot,
} from '@xr-school/simulation-runtime';
import { LessonSoundControls } from '../simulations/shared/LessonNarrationControls';
import { ACCEPTANCE_HOOKS } from './acceptanceHooks';

interface BrowserExperienceHudProps {
  title: string;
  snapshot: LessonSnapshot;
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
  feedbackTone?: 'error' | 'info';
  onReplayNarration?: () => void;
  onRestart?: () => void;
  confirmRestart?: string;
  soundControls?: boolean | 'no-captions';
  steadyActions?: boolean;
  helpText?: string;
  onPrevious(): void;
  onNext(): void;
}

export default function BrowserExperienceHud({
  title,
  snapshot,
  evidence,
  scaleNote,
  completed = false,
  completionEyebrow = 'Experiment complete',
  completionHeadline = 'Cycle observed and recorded',
  completionBody = 'You inspected the flower, transferred pollen, traced fertilisation, '
    + 'compared treatment with control, planted a seed, and identified the radicle and plumule.',
  completionActionLabel = 'Review final observation',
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
  onPrevious,
  onNext,
}: BrowserExperienceHudProps) {
  const [evidenceOpen, setEvidenceOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const progress = ((snapshot.stageIndex + 1) / snapshot.stageCount) * 100;

  return (
    <div className="simulation-experience__hud">
      <header className="simulation-experience__topbar">
        <strong>{title}</strong>
        <div className="simulation-experience__progress" aria-label={`Stage ${snapshot.stageIndex + 1} of ${snapshot.stageCount}`}>
          <i style={{ width: `${progress}%` }} />
        </div>
        <div className="simulation-experience__topbar-actions">
          <button
            type="button"
            aria-expanded={evidenceOpen}
            aria-controls="experience-evidence"
            onClick={() => setEvidenceOpen(value => !value)}
          >
            Evidence {evidence.length}
          </button>
          {onReplayNarration && soundControls && (
            <LessonSoundControls onReplay={onReplayNarration} captionsButton={soundControls !== 'no-captions'} style={SOUND_CONTROLS_STYLE} />
          )}
          {onReplayNarration && !soundControls && (
            <button
              type="button"
              className="secondary"
              data-testid={ACCEPTANCE_HOOKS.narrationReplay}
              onClick={onReplayNarration}
            >
              Replay narration
            </button>
          )}
          {onRestart && asking && (
            <div role="group" aria-label={confirmRestart} className="simulation-experience__confirm">
              <span>{confirmRestart}</span>
              <button
                type="button"
                className="simulation-experience__danger"
                onClick={() => {
                  setAsking(false);
                  onRestart();
                }}
              >
                Yes, start again
              </button>
              <button type="button" className="secondary" onClick={() => setAsking(false)}>
                Cancel
              </button>
            </div>
          )}
          {onRestart && !asking && (
            <button
              type="button"
              className="secondary"
              data-testid={ACCEPTANCE_HOOKS.restart}
              onClick={confirmRestart ? () => setAsking(true) : onRestart}
            >
              Restart
            </button>
          )}
        </div>
      </header>

      {scaleNote && (
        <aside className="simulation-experience__scale-note" aria-label="Scale note">
          {scaleNote}
        </aside>
      )}

      <aside
        id="experience-evidence"
        className="simulation-experience__evidence-drawer"
        data-open={evidenceOpen}
        aria-hidden={!evidenceOpen}
      >
        <span>Evidence observed</span>
        {evidence.length > 0 ? (
          <ul>{evidence.map(item => <li key={item}>{item}</li>)}</ul>
        ) : <p>Perform the experiment and observe what changes.</p>}
      </aside>

      {caption && (
        <p className="simulation-experience__caption" aria-live="polite">
          {caption}
        </p>
      )}

      {completed && (
        <section
          className="simulation-experience__complete-panel"
          data-testid={ACCEPTANCE_HOOKS.completion}
          aria-labelledby="experience-complete"
        >
          <span>{completionEyebrow}</span>
          <h2 id="experience-complete">{completionHeadline}</h2>
          <p>{completionBody}</p>
          <button type="button" className="secondary" onClick={onPrevious}>
            {completionActionLabel}
          </button>
        </section>
      )}

      {!completed && (
        <section className="simulation-experience__mission-dock" aria-labelledby="experience-mission">
          <div className="simulation-experience__stage-number">
            {String(snapshot.stageIndex + 1).padStart(2, '0')}
          </div>
          <div className="simulation-experience__stage-copy">
            <span>{snapshot.stageComplete ? 'Evidence captured' : 'Discover'}</span>
            <h2 id="experience-mission" data-testid={ACCEPTANCE_HOOKS.stageTitle}>
              {snapshot.stageTitle}
            </h2>
            <p data-testid={ACCEPTANCE_HOOKS.stageCue}>{snapshot.cue}</p>
            {helpText && <small>{helpText}</small>}
            {feedback && !assessment?.feedback && (
              <p
                data-testid={ACCEPTANCE_HOOKS.feedback}
                data-tone={feedbackTone}
                className="simulation-experience__feedback"
                role="status"
              >
                {feedbackTone === 'error' && <b aria-hidden="true">✕</b>}
                {feedback}
              </p>
            )}
          </div>
          {(primaryAction || snapshot.stageIndex > 0 || snapshot.stageComplete || steadyActions) && (
            <div className="simulation-experience__mission-actions" data-steady={steadyActions || undefined}>
              {primaryAction && (
                <button
                  type="button"
                  data-testid={ACCEPTANCE_HOOKS.primaryAction}
                  disabled={primaryAction.disabled}
                  onClick={primaryAction.onActivate}
                >
                  {primaryAction.label}
                </button>
              )}
              {snapshot.stageIndex > 0 && (
                <button type="button" className="secondary" onClick={onPrevious}>
                  Back
                </button>
              )}
              {steadyActions && snapshot.stageIndex === 0 && <span className="simulation-experience__slot" aria-hidden="true" />}
              {snapshot.stageComplete && (
                <button type="button" onClick={onNext}>
                  {snapshot.lessonComplete ? 'Complete' : 'Continue'}
                </button>
              )}
              {steadyActions && !snapshot.stageComplete && <span className="simulation-experience__slot" aria-hidden="true" />}
            </div>
          )}
          {!assessment && choices && choices.length > 0 && (
            <div role="group" aria-label="Investigation choices" className="simulation-experience__investigation-choices">
              {choices.map(choice => (
                <button key={choice.id} type="button" data-testid="interactive-choice" onClick={choice.onActivate}>
                  {choice.label}
                </button>
              ))}
            </div>
          )}
          {assessment && (
            <fieldset
              className="simulation-experience__assessment"
              aria-describedby={assessment.feedback
                ? `${assessment.promptId}-feedback`
                : undefined}
            >
              <legend>{assessment.question}</legend>
              {assessment.options.map(option => (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={assessment.selectedId === option.id}
                  onClick={() => assessment.onAnswer(option.id)}
                >
                  {option.label}
                </button>
              ))}
              {assessment.feedback && (
                <p
                  id={`${assessment.promptId}-feedback`}
                  data-testid={ACCEPTANCE_HOOKS.feedback}
                  role="status"
                >
                  {assessment.feedback}
                </p>
              )}
            </fieldset>
          )}
        </section>
      )}
    </div>
  );
}

/** The shared sound controls, sized to sit in the top bar. */
const SOUND_CONTROLS_STYLE = { padding: 2, borderWidth: 2 } as const;
