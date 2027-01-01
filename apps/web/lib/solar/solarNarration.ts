/** Everything that is said in the Solar System chapter, in lesson order. `narration/solar-system.srt` is written from this. */
import { RULES, SOLAR_STAGES, SOLAR_STEPS, solarPrompt, WELL_DONE, type SolarState } from './solarLesson';

/** What matters now: for the start of a step, and for Repeat. */
export function linesNow(state: SolarState): string[] {
  const step = RULES.current(state);
  if (!step || step.kind === 'watch') return [solarPrompt(state)];
  if (!state.notice) return [step.ask];
  return state.settled ? [state.notice.text] : [state.notice.text, step.ask];
}
/** What to say after something happened. */
export function linesAfter(before: SolarState, next: SolarState): string[] {
  if (next.stage !== before.stage || next.progress !== before.progress || next.beat !== before.beat) return linesNow(next);
  return next.notice && next.notice !== before.notice ? [next.notice.text] : [];
}
export function solarScript(): string[] {
  const lines = SOLAR_STAGES.flatMap(stage => SOLAR_STEPS[stage].flatMap(step => {
    if (step.kind === 'watch') return step.beats;
    if (step.kind === 'choice') return [step.ask, ...step.options.map(({ reply }) => reply)];
    return [step.ask, ...Object.values(step.hints), ...(step.goals.length > 1 ? step.goals.map(({ reply }) => reply) : []), step.done];
  }));
  return [...new Set([...lines, WELL_DONE])];
}
