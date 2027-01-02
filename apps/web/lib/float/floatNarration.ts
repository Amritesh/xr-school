/** Everything that is said in "What Floats, What Sinks?", in lesson order. `narration/float-or-sink.srt` is written from this. */
import { FLOAT_STAGES, FLOAT_STEPS, floatPrompt, RULES, WELL_DONE, type FloatState } from './floatLesson';

/** What matters now: for the start of a step, and for Repeat. */
export function linesNow(state: FloatState): string[] {
  const step = RULES.current(state);
  if (!step || step.kind === 'watch') return [floatPrompt(state)];
  if (!state.notice) return [step.ask];
  // After a guess the question is no longer open.
  return state.settled || state.reached.length > 0 ? [state.notice.text] : [state.notice.text, step.ask];
}
/** What to say after something happened. */
export function linesAfter(before: FloatState, next: FloatState): string[] {
  if (next.stage !== before.stage || next.progress !== before.progress || next.beat !== before.beat) return linesNow(next);
  return next.notice && next.notice !== before.notice ? [next.notice.text] : [];
}
export function floatScript(): string[] {
  const lines = FLOAT_STAGES.flatMap(stage => FLOAT_STEPS[stage].flatMap(step => {
    if (step.kind === 'watch') return step.beats;
    if (step.kind === 'choice') return [step.ask, ...step.options.map(({ reply }) => reply)];
    return [step.ask, ...Object.values(step.hints), ...step.goals.map(({ reply }) => reply), step.done];
  }));
  return [...new Set([...lines, WELL_DONE])];
}
