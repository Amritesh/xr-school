import { resultsOf } from '@/lib/light-lab/lessonView';
import { currentStep, LIGHT_GUIDES, LIGHT_STEPS, lightPrompt, phasesOf, type LightState } from '@/lib/lightLesson';
import styles from './LightStopGuide.module.css';

/** Says what the bench is asking, which part the child is in, what just happened and what to do now, with the results beside it. */
export default function LightStopGuide({ state }: { state: LightState }) {
  const guide = LIGHT_GUIDES[state.stage];
  const step = currentStep(state);
  // The mission counts its tasks instead.
  const parts = state.stage === 'mission' ? LIGHT_STEPS.mission.map(({ id }, index) => ({ id, label: '' })) : phasesOf(state.stage);
  const now = !step ? parts.length : state.stage === 'mission' ? state.progress.mission : parts.findIndex(({ id }) => id === step.phase);
  const results = resultsOf(state);
  return (
    <>
      <section className={styles.guide} aria-label="What we are finding out" data-testid="stop-guide">
        <header>
          <h2>{guide.question}</h2>
          <ol>
            {parts.map(({ id, label }, index) => (
              <li key={id} data-now={index === now || undefined} data-done={index < now || undefined} aria-current={index === now ? 'step' : undefined}>
                <i aria-hidden="true">{index < now ? '✓' : index + 1}</i>{label}
              </li>
            ))}
          </ol>
        </header>
        <div aria-live="polite">
          <p className={styles.result} data-tone={state.notice?.tone}>
            {state.notice?.tone === 'error' && <b aria-hidden="true">✕ </b>}{state.notice?.text ?? 'Look at the bench.'}
          </p>
          <p className={styles.ask}>{lightPrompt(state, 'Continue')}</p>
          {!step && guide.next && <p className={styles.next}>{guide.next}</p>}
        </div>
      </section>
      {results && (
        <table className={styles.board} data-testid="results-board">
          <caption>Results board</caption>
          <thead><tr>{results.heads.map(head => <th key={head} scope="col">{head}</th>)}</tr></thead>
          <tbody>
            {results.rows.map(({ label, cells, good }) => (
              <tr key={label} data-hit={good || undefined}>
                <th scope="row">{label}</th>
                {cells.map((cell, index) => <td key={results.heads[index + 1]}>{cell ?? 'Try it'}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
