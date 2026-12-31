/** Everything Pixi says in Plant Pollination, in lesson order. `narration/plant-pollination.srt` is written from this. */
import { POLLEN_STAGES, POLLEN_STEPS, pollenPrompt, RULES, WELL_DONE, type PollenState } from './pollenLesson';

/** What matters now: for the start of a step, and for Repeat. */
export function linesNow(state: PollenState): string[] {
  const step = RULES.current(state);
  if (!step || step.kind === 'watch') return [pollenPrompt(state)];
  if (!state.notice) return [step.ask];
  return state.settled ? [state.notice.text] : [state.notice.text, step.ask];
}
/** What to say after something happened. */
export function linesAfter(before: PollenState, next: PollenState): string[] {
  if (next.stage !== before.stage || next.progress !== before.progress || next.beat !== before.beat) return linesNow(next);
  return next.notice && next.notice !== before.notice ? [next.notice.text] : [];
}
export function pollenScript(): string[] {
  const lines = POLLEN_STAGES.flatMap(stage => POLLEN_STEPS[stage].flatMap(step => {
    if (step.kind === 'watch') return step.beats;
    if (step.kind === 'choice') return [step.ask, ...step.options.map(({ reply }) => reply)];
    // The last goal says `done`. Where the order is fixed, the reply to the last goal is never heard.
    const replies = step.goals.map(({ reply }) => reply);
    return [step.ask, ...Object.values(step.hints), ...(step.ordered || replies.length === 1 ? replies.slice(0, -1) : replies), step.done];
  }));
  return [...new Set([...lines, WELL_DONE])];
}
